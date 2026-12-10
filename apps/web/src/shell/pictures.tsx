import { cn } from '@moodynote/ui';
import type { ReactNode } from 'react';

export const PICTURES = {
  harbour: {
    warm: false,
    drawing: (
      <>
        <rect fill="#2e4656" height="140" width="200" />
        <rect fill="#22384a" height="48" width="200" y="92" />
        <rect fill="#3b5a6d" height="28" width="40" x="30" y="64" />
        <rect fill="#41637a" height="36" width="30" x="78" y="56" />
        <rect fill="#38566a" height="22" width="52" x="116" y="70" />
        <circle cx="44" cy="76" fill="#f3e4b0" r="2" />
        <circle cx="92" cy="68" fill="#f3e4b0" r="2" />
        <circle cx="140" cy="80" fill="#f3e4b0" r="2" />
      </>
    ),
  },
  pines: {
    warm: false,
    drawing: (
      <>
        <rect fill="#d6e4e8" height="140" width="200" />
        <path d="M0 90 L50 50 L90 84 L130 46 L200 96 V140 H0Z" fill="#8fa9b2" />
        <path
          d="M20 140 L36 92 L52 140Z M48 140 L66 84 L84 140Z M150 140 L166 96 L182 140Z M120 140 L134 100 L148 140Z"
          fill="#3e5d58"
        />
      </>
    ),
  },
  glacier: {
    warm: false,
    drawing: (
      <>
        <rect fill="#e8f1f4" height="140" width="200" />
        <path d="M0 100 L40 60 L70 80 L110 40 L160 78 L200 58 V140 H0Z" fill="#b2cbd6" />
        <path d="M0 118 L60 96 L120 112 L200 92 V140 H0Z" fill="#6f95a8" />
      </>
    ),
  },
  dunes: {
    warm: true,
    drawing: (
      <>
        <rect fill="#f2c98f" height="140" width="200" />
        <circle cx="150" cy="38" fill="#f8e6bf" r="16" />
        <path d="M0 92 C40 70 80 70 120 88 C150 100 175 96 200 84 V140 H0Z" fill="#d98a52" />
        <path d="M0 112 C50 96 90 104 130 118 C160 128 185 124 200 118 V140 H0Z" fill="#b8613a" />
      </>
    ),
  },
  terracotta: {
    warm: true,
    drawing: (
      <>
        <rect fill="#f3d7b6" height="140" width="200" />
        <path d="M10 80 L50 52 L90 80 Z" fill="#c25e36" />
        <rect fill="#e9b48a" height="60" width="64" x="18" y="80" />
        <path d="M80 92 L130 58 L180 92 Z" fill="#a9492b" />
        <rect fill="#dfa070" height="48" width="80" x="90" y="92" />
        <rect fill="#8a3b22" height="16" width="12" x="30" y="98" />
        <rect fill="#7a331d" height="18" width="14" x="118" y="108" />
      </>
    ),
  },
  sunset: {
    warm: true,
    drawing: (
      <>
        <rect fill="#eea062" height="140" width="200" />
        <rect fill="#f2b679" height="40" width="200" />
        <circle cx="100" cy="82" fill="#f9dcae" r="22" />
        <rect fill="#bf5d3d" height="54" width="200" y="86" />
        <rect fill="#f3c08c" height="3" rx="1.5" width="60" x="70" y="96" />
        <rect fill="#e7a173" height="3" rx="1.5" width="36" x="82" y="106" />
      </>
    ),
  },
} as const satisfies Record<string, { warm: boolean; drawing: ReactNode }>;

export type PictureName = keyof typeof PICTURES;

export const Picture = ({ name, className }: { name: PictureName; className?: string }) => (
  <svg
    aria-hidden
    className={cn('size-full rounded-[0.625rem]', className)}
    preserveAspectRatio="xMidYMid slice"
    viewBox="0 0 200 140"
  >
    {PICTURES[name].drawing}
  </svg>
);
