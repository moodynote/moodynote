import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const CORNERS = ['tile', 'item', 'control', 'group', 'card', 'tool', 'surface'] as const;

const cornerClassesFor = (side: string): string[] => CORNERS.map((corner) => `${side}-${corner}`);

// tailwind-merge misreads an undeclared token (text-body as a colour) and silently drops a class.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': ['text-body'],
      shadow: [
        'shadow-resting',
        'shadow-raised',
        'shadow-floating',
        'shadow-well',
        'shadow-well-danger',
        'shadow-selected',
      ],
      rounded: cornerClassesFor('rounded'),
      'rounded-t': cornerClassesFor('rounded-t'),
      'rounded-b': cornerClassesFor('rounded-b'),
      'rounded-l': cornerClassesFor('rounded-l'),
      'rounded-r': cornerClassesFor('rounded-r'),
    },
  },
});

export const cn = (...inputs: ClassValue[]): string => twMerge(clsx(inputs));
