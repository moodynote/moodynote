import type { BoardVersion } from '@moodynote/shared-types';
import { byDay, type Day } from '../../lib/days';

export type VersionDay = {
  when: Day<BoardVersion>['when'];
  versions: BoardVersion[];
};

export const versionDays = (versions: readonly BoardVersion[], now: Date): VersionDay[] =>
  byDay(versions, (version) => version.createdAt, now).map(({ when, items }) => ({
    when,
    versions: items,
  }));
