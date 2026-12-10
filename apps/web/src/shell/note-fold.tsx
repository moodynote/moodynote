/** The holder must be positioned, with a square bottom-right corner. */
export const NoteFold = ({ surfaceColor = 'var(--color-canvas)' }: { surfaceColor?: string }) => (
  <span
    aria-hidden
    className="pointer-events-none absolute bottom-0 right-0 size-5 rounded-tl-lg"
    style={{
      background: `linear-gradient(to top left, ${surfaceColor} 50%, rgb(0 0 0 / 0.14) 50%, rgb(0 0 0 / 0.03) 100%)`,
    }}
  />
);
