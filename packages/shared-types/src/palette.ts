import { z } from 'zod';

/** In menu order, the default first. The colours live in the tokens of packages/ui. */
export const PALETTE_NAMES = ['graphite', 'paper', 'slate', 'sage', 'plum', 'contrast'] as const;

export const paletteNameSchema = z.enum(PALETTE_NAMES);
export type PaletteName = z.infer<typeof paletteNameSchema>;

/** Unless the system asks for more contrast. */
export const DEFAULT_PALETTE: PaletteName = 'graphite';
