import { Button, INK_PALETTE, NOTE_PALETTE, cn, inkColor, paperBackground } from '@moodynote/ui';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CustomSwatch } from './custom-swatch';
import {
  SHAPE_SIZES,
  STROKE_SIZES,
  isShapeTool,
  isStrokeTool,
  type CanvasTool,
  type ShapeTool,
} from './drawing';
import { HIGHLIGHTER_OPACITY, type StrokeTool } from './stroke';

import { Glyph, TOOL_KEYS, Tile } from './tool-tile';

const TOOL_GLYPH: Record<Exclude<CanvasTool, 'select'>, ReactNode> = {
  arrow: (
    <>
      <path d="M5 19 19 5" />
      <path d="M11 5 19 5 19 13" />
    </>
  ),
  pen: (
    <>
      <path d="M15 4 20 9 9 20 4 21 5 16z" />
      <path d="M13.5 5.5 18.5 10.5" />
    </>
  ),
  marker: (
    <>
      <path d="M15 3 21 9 11 19 8 20 5 21 4 20 5 17 6 14z" />
      <path d="M9 13 11 15" />
    </>
  ),
  highlighter: (
    <>
      <path d="M13 3 21 11 12 20 6 20 4 18z" />
      <path d="M3 22 21 22" strokeWidth={2.5} />
    </>
  ),
  rectangle: <rect height="12" rx="1" width="16" x="4" y="6" />,
  ellipse: <ellipse cx="12" cy="12" rx="8" ry="6" />,
  line: <path d="M5 19 19 5" />,
  sticker: (
    <>
      <path d="M10 13c0-3-1.5-4-1.5-6a3.5 3.5 0 0 1 7 0c0 2-1.5 3-1.5 6" />
      <path d="M5 17v-2a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v2z" />
      <path d="M6 20.5h12" />
    </>
  ),
  eraser: (
    <>
      <path d="M9 21 4 16a2 2 0 0 1 0-3L14 3l7 7-11 11z" />
      <path d="M9 21 21 21" />
      <path d="M8 9 15 16" />
    </>
  ),
  laser: (
    <>
      <path d="M4 20c3.5 0 4.5-4 7.5-5.5S15 11 15.8 9.2" />
      <circle cx="17.5" cy="6.5" fill="currentColor" r="2.5" />
    </>
  ),
};

type ModalTool = Exclude<CanvasTool, 'select'>;

export const TOOL_GROUPS = {
  draw: ['pen', 'marker', 'highlighter', 'eraser'],
  shape: ['rectangle', 'ellipse', 'line'],
} as const satisfies Record<string, readonly ModalTool[]>;

export type ToolGroup = keyof typeof TOOL_GROUPS;

export const groupOf = (tool: CanvasTool): ToolGroup | null =>
  (Object.keys(TOOL_GROUPS) as ToolGroup[]).find((group) =>
    (TOOL_GROUPS[group] as readonly CanvasTool[]).includes(tool),
  ) ?? null;

const isGroup = (entry: ModalTool | ToolGroup): entry is ToolGroup => entry in TOOL_GROUPS;

export type ToolEntry = ModalTool | ToolGroup;

const TOOLBAR_ENTRIES: readonly ToolEntry[] = ['arrow', 'draw', 'shape', 'sticker', 'laser'];

export const CanvasTools = ({
  tool,
  onTool,
  offeredEntries,
}: {
  tool: CanvasTool;
  onTool: (tool: CanvasTool) => void;
  offeredEntries?: readonly ToolEntry[];
}) => {
  const { t } = useTranslation();
  const [lastToolOfGroup, setLastToolOfGroup] = useState<Record<ToolGroup, ModalTool>>({
    draw: 'pen',
    shape: 'rectangle',
  });
  const heldGroup = groupOf(tool);
  useEffect(() => {
    if (heldGroup === null) return;
    setLastToolOfGroup((current) =>
      current[heldGroup] === tool ? current : { ...current, [heldGroup]: tool },
    );
  }, [heldGroup, tool]);

  return (
    <>
      {(offeredEntries ?? TOOLBAR_ENTRIES).map((option) => {
        if (isGroup(option)) {
          const shown = heldGroup === option ? (tool as ModalTool) : lastToolOfGroup[option];
          return (
            <Tile
              glyph={<Glyph>{TOOL_GLYPH[shown]}</Glyph>}
              hint={t('tile.shortcut', {
                name: t(`canvas.tool.${shown}`),
                key: TOOL_KEYS[shown].toUpperCase(),
              })}
              key={option}
              label={t(`canvas.group.${option}`)}
              onClick={() => onTool(heldGroup === option ? 'select' : shown)}
              selected={heldGroup === option}
              shortcut={TOOL_KEYS[shown]}
            />
          );
        }
        return (
          <Tile
            glyph={<Glyph>{TOOL_GLYPH[option]}</Glyph>}
            key={option}
            label={t(`canvas.tool.${option}`)}
            onClick={() => onTool(tool === option ? 'select' : option)}
            selected={tool === option}
            shortcut={TOOL_KEYS[option]}
          />
        );
      })}
    </>
  );
};

export const ToolSettings = ({
  tool,
  onTool,
  color,
  size,
  onColor,
  onSize,
}: {
  tool: CanvasTool;
  onTool: (tool: CanvasTool) => void;
  color: string;
  size: number;
  onColor: (hex: string) => void;
  onSize: (size: number) => void;
}) => {
  const { t } = useTranslation();
  const group = groupOf(tool);
  if (group === null) return null;

  return (
    <div className="pointer-events-auto flex items-center gap-1 rounded-panel bg-surface p-1.5 shadow-floating">
      <div aria-label={t(`canvas.group.${group}`)} className="flex items-center gap-1" role="group">
        {TOOL_GROUPS[group].map((option) => (
          <Button
            aria-label={t(`canvas.tool.${option}`)}
            aria-pressed={tool === option}
            key={option}
            onClick={() => onTool(option)}
            selected={tool === option}
            size="icon-sm"
            title={t('tile.shortcut', {
              name: t(`canvas.tool.${option}`),
              key: TOOL_KEYS[option].toUpperCase(),
            })}
            variant="tool"
          >
            <Glyph className="size-4">{TOOL_GLYPH[option]}</Glyph>
          </Button>
        ))}
      </div>
      {(isStrokeTool(tool) || isShapeTool(tool)) && (
        <>
          <span aria-hidden className="mx-1 h-5 w-px bg-border" />
          <InkControls color={color} onColor={onColor} onSize={onSize} size={size} tool={tool} />
        </>
      )}
    </div>
  );
};

const MAX_PREVIEW_DOT_SIZE = 18;

const InkControls = ({
  tool,
  color,
  size,
  onColor,
  onSize,
}: {
  tool: StrokeTool | ShapeTool;
  color: string;
  size: number;
  onColor: (hex: string) => void;
  onSize: (size: number) => void;
}) => {
  const { t } = useTranslation();
  const palette = tool === 'highlighter' ? NOTE_PALETTE : INK_PALETTE;
  const sizes = isStrokeTool(tool) ? STROKE_SIZES[tool] : SHAPE_SIZES;
  // A swatch previews the painted colour, which differs from the stored hex in the dark theme.
  const paint = (hex: string) => (tool === 'highlighter' ? paperBackground(hex) : inkColor(hex));

  return (
    <>
      <div className="flex items-center gap-1">
        {palette.map((entry) => (
          <button
            aria-label={t(`color.${entry.name}`)}
            aria-pressed={entry.hex === color}
            className={cn(
              'size-5 rounded-full border transition-transform hover:scale-110',
              entry.hex === color ? 'border-foreground' : 'border-border',
            )}
            key={entry.name}
            onClick={() => onColor(entry.hex)}
            style={{
              background: paint(entry.hex),
              opacity: tool === 'highlighter' ? HIGHLIGHTER_OPACITY + 0.3 : 1,
            }}
            type="button"
          />
        ))}
        <CustomSwatch
          isSelected={!palette.some((entry) => entry.hex === color)}
          current={color}
          onPick={onColor}
          paint={paint}
          swatchStyle={{ opacity: tool === 'highlighter' ? HIGHLIGHTER_OPACITY + 0.3 : 1 }}
        />
      </div>

      <span aria-hidden className="mx-1 h-5 w-px bg-border" />

      <div className="flex items-center gap-1">
        {sizes.map((option, step) => (
          <Button
            aria-label={t(`canvas.strokeSize.${['thin', 'medium', 'thick'][step] ?? 'medium'}`)}
            aria-pressed={option === size}
            key={option}
            onClick={() => onSize(option)}
            selected={option === size}
            size="icon-sm"
            variant="tool"
          >
            <span
              className="rounded-full"
              style={{
                background: paint(color),
                height: Math.min(option, MAX_PREVIEW_DOT_SIZE),
                opacity: tool === 'highlighter' ? HIGHLIGHTER_OPACITY + 0.3 : 1,
                width: Math.min(option, MAX_PREVIEW_DOT_SIZE),
              }}
            />
          </Button>
        ))}
      </div>
    </>
  );
};
