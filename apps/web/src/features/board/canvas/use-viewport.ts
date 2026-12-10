import { MOTION } from '@moodynote/ui';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { panToReveal, type Point, type Rect, type Viewport } from './geometry';
import { isTypingTarget } from './keys';
import { cubicBezier } from './smooth';

const MIN_SCALE = 0.25;
const MAX_SCALE = 3;
const MAX_FIT_SCALE = 1;

const FIT_MARGIN_PX = 64;

const REVEAL_MARGIN_PX = 96;

const clampScale = (value: number): number => Math.min(MAX_SCALE, Math.max(MIN_SCALE, value));

const VIEW_EASE = cubicBezier(...MOTION.view.bezier);

const isInsidePanel = (target: EventTarget | null, surface: HTMLElement): boolean => {
  for (let node = target instanceof Element ? target : null; node !== null && node !== surface;) {
    if (node.hasAttribute('data-board-panel')) return true;
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
};

export const useViewport = (
  surface: RefObject<HTMLElement | null>,
  onUserMove?: () => void,
): {
  viewport: Viewport;
  panning: boolean;
  panReady: boolean;
  startPan: (event: React.PointerEvent) => void;
  zoomBy: (factor: number) => void;
  zoomTo: (scale: number) => void;
  zoomToFit: (rect: Rect | null) => void;
  reveal: (rect: Rect) => void;
  centreOn: (point: Point) => void;
  showRect: (rect: Rect) => void;
  panBy: (dx: number, dy: number) => void;
  // In screen coordinates.
  pinch: (from: Point, to: Point, ratio: number) => void;
} => {
  const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, scale: 1 });
  const [panning, setPanning] = useState(false);
  const [panReady, setPanReady] = useState(false);

  const panGesture = useRef<{ pointerId: number; startX: number; startY: number } | null>(null);
  const onUserMoveRef = useRef(onUserMove);
  onUserMoveRef.current = onUserMove;
  const reportUserMove = useCallback(() => onUserMoveRef.current?.(), []);

  const drawnViewport = useRef(viewport);
  drawnViewport.current = viewport;
  const glide = useRef<{ frame: number; to: Viewport } | null>(null);
  const stopGlide = useCallback(() => {
    if (glide.current !== null) cancelAnimationFrame(glide.current.frame);
    glide.current = null;
  }, []);
  useEffect(() => stopGlide, [stopGlide]);

  const glideTo = useCallback(
    (computeTarget: (current: Viewport) => Viewport) => {
      const to = computeTarget(glide.current?.to ?? drawnViewport.current);
      stopGlide();
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setViewport(to);
        return;
      }

      const from = drawnViewport.current;
      const start = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, (now - start) / MOTION.view.duration);
        const eased = VIEW_EASE(progress);
        setViewport({
          x: from.x + (to.x - from.x) * eased,
          y: from.y + (to.y - from.y) * eased,
          scale: from.scale + (to.scale - from.scale) * eased,
        });
        glide.current = progress < 1 ? { frame: requestAnimationFrame(step), to } : null;
      };
      glide.current = { frame: requestAnimationFrame(step), to };
    },
    [stopGlide],
  );

  const startPan = useCallback(
    (event: React.PointerEvent) => {
      if (event.button !== 0 && event.button !== 1) return;

      stopGlide();
      panGesture.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      setPanning(true);
    },
    [stopGlide],
  );

  useEffect(() => {
    // Not :focus-visible, which also matches a trigger a menu refocuses after a click.
    let isUsingKeyboard = false;
    const onPress = () => {
      isUsingKeyboard = false;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab') isUsingKeyboard = true;
      if (event.key !== ' ' || isTypingTarget(event.target)) return;
      if (
        event.target instanceof Element &&
        event.target.closest(
          '[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]',
        )
      ) {
        return;
      }
      const control =
        event.target instanceof HTMLElement
          ? event.target.closest('button, a, [role="button"]')
          : null;
      if (control instanceof HTMLElement) {
        if (isUsingKeyboard) return;
        control.blur();
        event.stopPropagation();
      }
      event.preventDefault();
      setPanReady(true);
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === ' ') setPanReady(false);
    };

    // A window that loses focus mid-gesture never sees the key come back up.
    const onBlur = () => setPanReady(false);

    window.addEventListener('pointerdown', onPress, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('pointerdown', onPress, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const zoomAboutCentre = useCallback(
    (nextScale: (current: number) => number) => {
      const element = surface.current;
      if (element === null) return;
      const bounds = element.getBoundingClientRect();
      const centreX = bounds.width / 2;
      const centreY = bounds.height / 2;

      glideTo((current) => {
        const scale = clampScale(nextScale(current.scale));
        const ratio = scale / current.scale;
        return {
          scale,
          x: centreX - (centreX - current.x) * ratio,
          y: centreY - (centreY - current.y) * ratio,
        };
      });
    },
    [surface, glideTo],
  );

  const zoomBy = useCallback(
    (factor: number) => {
      reportUserMove();
      zoomAboutCentre((current) => current * factor);
    },
    [zoomAboutCentre, reportUserMove],
  );
  const zoomTo = useCallback(
    (scale: number) => {
      reportUserMove();
      zoomAboutCentre(() => scale);
    },
    [zoomAboutCentre, reportUserMove],
  );

  const zoomToFit = useCallback(
    (rect: Rect | null) => {
      const element = surface.current;
      if (element === null) return;
      const bounds = element.getBoundingClientRect();
      reportUserMove();

      glideTo(() => {
        if (rect === null || rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0, scale: 1 };

        const scale = clampScale(
          Math.min(
            (bounds.width - FIT_MARGIN_PX * 2) / rect.width,
            (bounds.height - FIT_MARGIN_PX * 2) / rect.height,
            MAX_FIT_SCALE,
          ),
        );

        return {
          scale,
          x: (bounds.width - rect.width * scale) / 2 - rect.x * scale,
          y: (bounds.height - rect.height * scale) / 2 - rect.y * scale,
        };
      });
    },
    [surface, reportUserMove, glideTo],
  );

  const reveal = useCallback(
    (rect: Rect) => {
      const element = surface.current;
      if (element === null) return;
      const { width, height } = element.getBoundingClientRect();
      reportUserMove();
      glideTo((current) => panToReveal(current, { width, height }, rect, REVEAL_MARGIN_PX));
    },
    [surface, reportUserMove, glideTo],
  );

  const centreOn = useCallback(
    (point: Point) => {
      const element = surface.current;
      if (element === null) return;
      const { width, height } = element.getBoundingClientRect();
      reportUserMove();
      glideTo((current) => ({
        ...current,
        x: width / 2 - point.x * current.scale,
        y: height / 2 - point.y * current.scale,
      }));
    },
    [surface, reportUserMove, glideTo],
  );

  const showRect = useCallback(
    (rect: Rect) => {
      const element = surface.current;
      if (element === null || rect.width <= 0 || rect.height <= 0) return;
      const { width, height } = element.getBoundingClientRect();
      const scale = clampScale(Math.min(width / rect.width, height / rect.height));
      stopGlide();
      setViewport({
        scale,
        x: (width - rect.width * scale) / 2 - rect.x * scale,
        y: (height - rect.height * scale) / 2 - rect.y * scale,
      });
    },
    [surface, stopGlide],
  );

  const panBy = useCallback(
    (dx: number, dy: number) => {
      if (dx === 0 && dy === 0) return;
      stopGlide();
      reportUserMove();
      setViewport((current) => ({ ...current, x: current.x + dx, y: current.y + dy }));
    },
    [reportUserMove, stopGlide],
  );

  const pinch = useCallback(
    (from: Point, to: Point, ratio: number) => {
      const element = surface.current;
      if (element === null) return;
      const bounds = element.getBoundingClientRect();
      stopGlide();
      reportUserMove();
      setViewport((current) => {
        const scale = clampScale(current.scale * ratio);
        const appliedRatio = scale / current.scale;
        return {
          scale,
          x: to.x - bounds.left - (from.x - bounds.left - current.x) * appliedRatio,
          y: to.y - bounds.top - (from.y - bounds.top - current.y) * appliedRatio,
        };
      });
    },
    [surface, reportUserMove, stopGlide],
  );

  useEffect(() => {
    const element = surface.current;
    if (element === null) return undefined;

    const onWheel = (event: WheelEvent) => {
      if (isInsidePanel(event.target, element)) {
        if (event.ctrlKey || event.metaKey) event.preventDefault();
        return;
      }
      event.preventDefault();
      stopGlide();
      reportUserMove();
      const bounds = element.getBoundingClientRect();
      const pointerX = event.clientX - bounds.left;
      const pointerY = event.clientY - bounds.top;

      setViewport((current) => {
        // A trackpad pinch arrives as a wheel event with ctrlKey set.
        if (!event.ctrlKey && !event.metaKey) {
          return { ...current, x: current.x - event.deltaX, y: current.y - event.deltaY };
        }

        const scale = clampScale(current.scale * Math.exp(-event.deltaY / 400));
        const ratio = scale / current.scale;
        return {
          scale,
          x: pointerX - (pointerX - current.x) * ratio,
          y: pointerY - (pointerY - current.y) * ratio,
        };
      });
    };

    // Not React's onWheel: a passive listener cannot stop a pinch from zooming the page.
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [surface, reportUserMove, stopGlide]);

  useEffect(() => {
    if (!panning) return undefined;

    const onMove = (event: PointerEvent) => {
      const active = panGesture.current;
      if (active?.pointerId !== event.pointerId) return;

      const dx = event.clientX - active.startX;
      const dy = event.clientY - active.startY;
      if (dx !== 0 || dy !== 0) reportUserMove();
      panGesture.current = { ...active, startX: event.clientX, startY: event.clientY };
      setViewport((current) => ({ ...current, x: current.x + dx, y: current.y + dy }));
    };

    const onUp = () => {
      panGesture.current = null;
      setPanning(false);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [panning, reportUserMove]);

  return {
    viewport,
    panning,
    panReady,
    startPan,
    zoomBy,
    zoomTo,
    zoomToFit,
    reveal,
    centreOn,
    showRect,
    panBy,
    pinch,
  };
};
