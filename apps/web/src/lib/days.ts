const localDayKey = (moment: Date): string =>
  `${String(moment.getFullYear())}-${String(moment.getMonth() + 1)}-${String(moment.getDate())}`;

export type NamedDay = 'today' | 'yesterday' | Date;

export const dayNamed = (moment: Date, now: Date): NamedDay => {
  const dayKey = localDayKey(moment);
  if (dayKey === localDayKey(now)) return 'today';
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return dayKey === localDayKey(yesterday) ? 'yesterday' : moment;
};

export type Day<Item> = {
  when: NamedDay;
  items: Item[];
};

/** Only neighbouring items are grouped, so the items must arrive sorted by time. */
export const byDay = <Item>(
  items: readonly Item[],
  timestampOf: (item: Item) => string,
  now: Date,
): Day<Item>[] => {
  const days: (Day<Item> & { key: string })[] = [];
  for (const item of items) {
    const moment = new Date(timestampOf(item));
    const dayKey = localDayKey(moment);
    const lastDay = days.at(-1);
    if (lastDay?.key === dayKey) {
      lastDay.items.push(item);
      continue;
    }
    days.push({ key: dayKey, when: dayNamed(moment, now), items: [item] });
  }
  return days.map(({ when, items: dayItems }) => ({ when, items: dayItems }));
};
