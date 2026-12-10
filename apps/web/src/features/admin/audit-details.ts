import {
  AUDIT_TARGET_BY_METADATA_KEY,
  type AuditEvent,
  type AuditTarget,
} from '@moodynote/shared-types';
import type { TFunction } from 'i18next';

export type AuditDetail = { key: string; label: string; value: string };

type Names = Readonly<Record<string, string>>;

const RECORDED_NAME_KEY: Partial<Record<AuditTarget, string>> = {
  board: 'title',
  workspace: 'name',
  group: 'name',
  invite: 'email',
  webhook: 'name',
};

const NAMEABLE_TARGETS = new Set<string>(Object.values(AUDIT_TARGET_BY_METADATA_KEY));

const VALUE_TRANSLATION_PREFIX: Record<string, string> = {
  globalRole: 'globalRole',
  role: 'role',
  workspaceRole: 'role',
  scope: 'apiKeys.scope',
  format: 'webhooks.formats',
  via: 'audit.via',
  reason: 'audit.reason',
};

const LIST_TRANSLATION_PREFIX: Record<string, string> = {
  events: 'webhooks.event',
  changed: 'audit.setting',
};

const DATE_KEYS = new Set(['goes', 'expiresAt']);

const formatValue = (
  key: string,
  value: string | number | boolean,
  names: Names,
  t: TFunction,
  dateFormat: Intl.DateTimeFormat,
): string => {
  if (typeof value === 'boolean') return t(value ? 'audit.yes' : 'audit.no');
  if (typeof value === 'number') return String(value);
  if (key in AUDIT_TARGET_BY_METADATA_KEY) return names[value] ?? t('audit.gone');
  if (DATE_KEYS.has(key)) {
    const moment = new Date(value);
    return Number.isNaN(moment.getTime()) ? value : dateFormat.format(moment);
  }
  const valuePrefix = VALUE_TRANSLATION_PREFIX[key];
  if (valuePrefix !== undefined) return t(`${valuePrefix}.${value}`, { defaultValue: value });
  const listPrefix = LIST_TRANSLATION_PREFIX[key];
  if (listPrefix !== undefined) {
    return value
      .split(', ')
      .map((word) => t(`${listPrefix}.${word}`, { defaultValue: word }))
      .join(', ');
  }
  return value;
};

export const auditDetails = (
  event: AuditEvent,
  names: Names,
  t: TFunction,
  dateFormat: Intl.DateTimeFormat,
): AuditDetail[] => {
  const { metadata, targetType, targetId } = event;
  const details: AuditDetail[] = [];
  const nameKey = targetType === null ? undefined : RECORDED_NAME_KEY[targetType];
  const recordedValue = nameKey === undefined ? undefined : metadata[nameKey];
  const recordedName =
    typeof recordedValue === 'string' && recordedValue !== '' ? recordedValue : undefined;

  let isTargetShown = false;
  if (targetType !== null && targetId !== null && targetId !== event.actor?.id) {
    const targetName = recordedName ?? names[targetId];
    if (targetName !== undefined || NAMEABLE_TARGETS.has(targetType)) {
      details.push({
        key: 'target',
        label: t(`audit.target.${targetType}`),
        value: targetName ?? t('audit.gone'),
      });
      isTargetShown = true;
    }
  }

  for (const [key, value] of Object.entries(metadata)) {
    if (value === null || value === '') continue;
    if (isTargetShown && key === nameKey && recordedName !== undefined) continue;
    details.push({
      key,
      label: t(`audit.detail.${key}`, { defaultValue: key }),
      value: formatValue(key, value, names, t, dateFormat),
    });
  }
  return details;
};
