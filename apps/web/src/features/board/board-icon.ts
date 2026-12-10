import { useEffect, useMemo, useState } from 'react';
import { loadIcons, toSearchable, type IconComponent } from './canvas/icon-set';

const SYNONYMS: Record<string, string> = {
  design: 'Palette',
  art: 'Palette',
  colour: 'Palette',
  color: 'Palette',
  moodboard: 'Images',
  mood: 'Images',
  reference: 'Bookmark',
  references: 'Bookmark',
  refs: 'Bookmark',
  ref: 'Bookmark',
  inspiration: 'Sparkles',
  idea: 'Lightbulb',
  ideas: 'Lightbulb',
  brainstorm: 'Lightbulb',
  character: 'User',
  characters: 'Users',
  npc: 'Users',
  enemy: 'Skull',
  enemies: 'Skull',
  boss: 'Skull',
  level: 'Map',
  levels: 'Map',
  world: 'Globe',
  environment: 'Mountain',
  landscape: 'Mountain',
  ui: 'LayoutDashboard',
  ux: 'LayoutDashboard',
  hud: 'LayoutDashboard',
  audio: 'Music',
  sound: 'Music',
  soundtrack: 'Music',
  story: 'BookOpen',
  narrative: 'BookOpen',
  lore: 'BookOpen',
  writing: 'PenLine',
  dialogue: 'MessageSquare',
  animation: 'Clapperboard',
  video: 'Film',
  photo: 'Camera',
  photos: 'Camera',
  screenshots: 'Camera',
  code: 'Code',
  tech: 'Cpu',
  weapons: 'Swords',
  weapon: 'Sword',
  items: 'Package',
  inventory: 'Package',
  quests: 'Scroll',
  quest: 'Scroll',
  magic: 'Wand',
  marketing: 'Megaphone',
  todo: 'ListTodo',
  tasks: 'ListTodo',
  kanban: 'SquareKanban',
  planning: 'CalendarDays',
  roadmap: 'Signpost',
  research: 'Search',
  notes: 'StickyNote',
  archive: 'Archive',
};

const STOPWORDS = new Set(['the', 'and', 'for', 'with', 'new', 'board', 'boards', 'workspace']);

type TermIndex = Map<string, string>;

const termIndexCache = new WeakMap<Map<string, IconComponent>, TermIndex>();

// The shortest name wins each term, so every client derives the same icon from the same title.
const termIndexFor = (icons: Map<string, IconComponent>): TermIndex => {
  const cachedIndex = termIndexCache.get(icons);
  if (cachedIndex !== undefined) return cachedIndex;

  const index: TermIndex = new Map();
  const names = [...icons.keys()].sort((a, b) => a.length - b.length || a.localeCompare(b));
  for (const name of names) {
    for (const term of toSearchable(name).split(' ')) {
      if (!index.has(term)) index.set(term, name);
    }
  }

  termIndexCache.set(icons, index);
  return index;
};

export const iconForTitle = (title: string, icons: Map<string, IconComponent>): string | null => {
  const index = termIndexFor(icons);
  const words = title
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !STOPWORDS.has(word));

  for (const word of words) {
    const synonymIcon = SYNONYMS[word];
    if (synonymIcon !== undefined && icons.has(synonymIcon)) return synonymIcon;

    const namedIcon = index.get(word) ?? index.get(word.replace(/s$/, ''));
    if (namedIcon !== undefined) return namedIcon;
  }

  return null;
};

// A null icon or color means the default.
export type BoardFace = {
  icon: string | null;
  color: string | null;
  pictureVersion?: number | null;
};

export const useIconSet = (): Map<string, IconComponent> | null => {
  const [icons, setIcons] = useState<Map<string, IconComponent> | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadIcons().then((loaded) => {
      if (!cancelled) setIcons(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return icons;
};

export const useBoardIcon = (
  storedIcon: string | null | undefined,
  title: string | null | undefined,
): string | null => {
  const icons = useIconSet();

  return useMemo(() => {
    if (storedIcon != null) return storedIcon;
    if (title == null || icons === null) return null;
    return iconForTitle(title, icons);
  }, [storedIcon, title, icons]);
};
