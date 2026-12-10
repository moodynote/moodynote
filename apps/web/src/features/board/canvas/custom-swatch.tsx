import { cn } from '@moodynote/ui';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { hexToHsv, hsvToHex, type Hsv } from './color-math';
import { loadRecentColors, rememberColor } from './recent-colors';

const WHEEL = 'conic-gradient(#e5484d, #f5a524, #46a758, #00a2c7, #3e63dd, #ab4aba, #e5484d)';

const HUES =
  'linear-gradient(to right, #f00, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00)';

const FALLBACK_HSV: Hsv = { h: 20, s: 0.6, v: 0.85 };

const ratioWithin = (event: PointerEvent): { x: number; y: number } => {
  const rect = event.currentTarget.getBoundingClientRect();
  return {
    x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
    y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
  };
};

const ColorPicker = ({
  current,
  paint,
  onPick,
}: {
  current: string;
  paint: (hex: string) => string;
  onPick: (hex: string) => void;
}) => {
  const { t } = useTranslation();
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(current) ?? FALLBACK_HSV);
  const [hexField, setHexField] = useState<string>(() =>
    hexToHsv(current) === null ? hsvToHex(FALLBACK_HSV) : current.toLowerCase(),
  );
  const [recents] = useState(loadRecentColors);

  const apply = (next: Hsv) => {
    setHsv(next);
    const hex = hsvToHex(next);
    setHexField(hex);
    onPick(hex);
  };

  const dragHandlers = (handlePointer: (event: PointerEvent) => void) => ({
    onPointerDown: (event: PointerEvent) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      handlePointer(event);
    },
    onPointerMove: (event: PointerEvent) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) handlePointer(event);
    },
  });

  return (
    <div className={cn('flex w-48 flex-col gap-2 rounded-panel bg-surface p-2', 'shadow-floating')}>
      <div
        // Pointer only: the hex field below is the keyboard's way in.
        className="relative h-28 w-full cursor-crosshair touch-none rounded-tile border border-border"
        data-colour-square
        style={{
          background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.h} 100% 50%))`,
        }}
        {...dragHandlers((event) => {
          const { x, y } = ratioWithin(event);
          apply({ ...hsv, s: x, v: 1 - y });
        })}
      >
        <span
          className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-resting"
          style={{
            background: hsvToHex(hsv),
            left: `${hsv.s * 100}%`,
            top: `${(1 - hsv.v) * 100}%`,
          }}
        />
      </div>

      <div
        className="relative h-3 w-full cursor-ew-resize touch-none rounded-full"
        style={{ background: HUES }}
        {...dragHandlers((event) => {
          apply({ ...hsv, h: Math.min(359.9, ratioWithin(event).x * 360) });
        })}
      >
        <span
          className="pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-resting"
          style={{ background: `hsl(${hsv.h} 100% 50%)`, left: `${(hsv.h / 360) * 100}%` }}
        />
      </div>

      <input
        aria-label={t('color.hex')}
        className="h-7 w-full rounded-tile bg-field px-2 text-xs tabular-nums shadow-well"
        onChange={(event) => {
          const value = event.target.value;
          setHexField(value);
          const parsed = hexToHsv(value);
          if (parsed !== null) {
            setHsv(parsed);
            onPick(hsvToHex(parsed));
          }
        }}
        spellCheck={false}
        value={hexField}
      />

      {recents.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {recents.map((hex) => (
            <button
              aria-label={hex}
              aria-pressed={hex === hexField}
              className={cn(
                'size-5 rounded-full border transition-transform hover:scale-110',
                hex === hexField ? 'border-foreground' : 'border-border',
              )}
              key={hex}
              onClick={() => {
                const parsed = hexToHsv(hex);
                if (parsed !== null) {
                  setHsv(parsed);
                  setHexField(hex);
                  onPick(hex);
                }
              }}
              style={{ background: paint(hex) }}
              title={hex}
              type="button"
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const CustomSwatch = ({
  current,
  isSelected,
  paint,
  swatchStyle,
  openDown = false,
  onPick,
}: {
  current: string;
  isSelected: boolean;
  paint: (hex: string) => string;
  swatchStyle?: CSSProperties;
  openDown?: boolean;
  onPick: (hex: string) => void;
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const lastAppliedColor = useRef<string | null>(null);
  // Null until the panel has been measured.
  const [placement, setPlacement] = useState<{ down: boolean; shift: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setPlacement(null);
      return;
    }
    const panel = panelRef.current;
    const wrapper = wrapperRef.current;
    if (panel === null || wrapper === null) return;

    const MARGIN = 8;
    const GAP = 12;
    const size = { width: panel.offsetWidth, height: panel.offsetHeight };
    const wrapperRect = wrapper.getBoundingClientRect();

    const fitsAbove = wrapperRect.top - GAP - size.height >= MARGIN;
    const fitsBelow = wrapperRect.bottom + GAP + size.height <= window.innerHeight - MARGIN;
    const down = openDown ? fitsBelow || !fitsAbove : !(fitsAbove || !fitsBelow);

    const desiredLeft = wrapperRect.left + wrapperRect.width / 2 - size.width / 2;
    const clampedLeft = Math.min(
      Math.max(desiredLeft, MARGIN),
      window.innerWidth - size.width - MARGIN,
    );
    setPlacement({ down, shift: clampedLeft - desiredLeft });
  }, [open, openDown]);

  const close = useCallback(() => {
    setOpen(false);
    if (lastAppliedColor.current !== null) rememberColor(lastAppliedColor.current);
    lastAppliedColor.current = null;
  }, []);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close();
      }
    };
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!(event.target instanceof Node) || wrapperRef.current?.contains(event.target) === true) {
        return;
      }
      close();
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [open, close]);

  return (
    <span className="relative" ref={wrapperRef}>
      <button
        aria-expanded={open}
        aria-label={t('color.custom')}
        className={cn(
          'block size-5 rounded-full border transition-transform hover:scale-110',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          isSelected ? 'border-foreground' : 'border-border',
        )}
        onClick={() => (open ? close() : setOpen(true))}
        style={isSelected ? { background: paint(current), ...swatchStyle } : { background: WHEEL }}
        title={t('color.custom')}
        type="button"
      />
      {open && (
        <div
          className="absolute left-1/2 z-[var(--z-raised)]"
          ref={panelRef}
          style={{
            transform: `translateX(calc(-50% + ${placement?.shift ?? 0}px))`,
            visibility: placement === null ? 'hidden' : undefined,
            ...((placement?.down ?? openDown)
              ? { top: 'calc(100% + 12px)' }
              : { bottom: 'calc(100% + 12px)' }),
          }}
        >
          <ColorPicker
            current={current}
            onPick={(hex) => {
              lastAppliedColor.current = hex;
              onPick(hex);
            }}
            paint={paint}
          />
        </div>
      )}
    </span>
  );
};
