import type { ComponentType, SVGProps } from 'react';

export type IconComponent = ComponentType<
  SVGProps<SVGSVGElement> & {
    size?: number | string;
    strokeWidth?: number | string;
    absoluteStrokeWidth?: boolean;
  }
>;

const NON_ICON_EXPORTS = new Set(['Icon', 'createLucideIcon', 'default']);

export const toSearchable = (name: string): string =>
  name.replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase();

let iconsPromise: Promise<Map<string, IconComponent>> | null = null;

export const loadIcons = (): Promise<Map<string, IconComponent>> => {
  iconsPromise ??= import('lucide-react').then((module) => {
    const icons = new Map<string, IconComponent>();
    const seenComponents = new Set<unknown>();

    for (const [name, value] of Object.entries(module)) {
      // lucide also exports each icon as NameIcon, LucideName and old aliases: keep the plain name.
      if (NON_ICON_EXPORTS.has(name) || !/^[A-Z]/.test(name)) continue;
      if (name.endsWith('Icon') || name.startsWith('Lucide')) continue;
      if (seenComponents.has(value)) continue;

      seenComponents.add(value);
      icons.set(name, value as IconComponent);
    }

    return icons;
  });

  return iconsPromise;
};
