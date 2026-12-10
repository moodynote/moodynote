import {
  AUDIT_ACTIONS,
  auditPageSchema,
  type AuditAction,
  type AuditEvent,
  type UserId,
} from '@moodynote/shared-types';
import { Button, Select } from '@moodynote/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiRequest } from '../../lib/api-client';
import { byDay, type Day } from '../../lib/days';
import { InlineLoading } from '../../shell/app-loading';
import { EmptySlip, Page, PageHeader, PageSection } from '../../shell/page';
import { QueryError } from '../../shell/query-error';
import { RetentionSetting } from './admin-instance-screen';
import { auditDetails } from './audit-details';

type Person = { id: UserId; name: string };

const useAudit = (action: AuditAction | null, person: Person | null) =>
  useInfiniteQuery({
    queryKey: ['admin', 'audit', action, person?.id],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => {
      const searchParams = new URLSearchParams();
      if (action !== null) searchParams.set('action', action);
      if (person !== null) searchParams.set('actor', person.id);
      if (pageParam !== null) searchParams.set('before', pageParam);
      const searchString = searchParams.toString();
      return apiRequest(`/admin/audit${searchString === '' ? '' : `?${searchString}`}`, {
        schema: auditPageSchema,
        signal,
      });
    },
    getNextPageParam: (page) => page.next,
  });

export const AdminAuditScreen = () => {
  const { t, i18n } = useTranslation();
  const [action, setAction] = useState<AuditAction | null>(null);
  const [person, setPerson] = useState<Person | null>(null);
  const audit = useAudit(action, person);
  const events = audit.data?.pages.flatMap((page) => page.events) ?? [];
  const namesById = Object.assign(
    {},
    ...(audit.data?.pages.map((page) => page.names) ?? []),
  ) as Record<string, string>;
  const now = new Date();
  const formatDay = (when: Day<AuditEvent>['when']): string => {
    if (when === 'today') return t('common.today');
    if (when === 'yesterday') return t('common.yesterday');
    return new Intl.DateTimeFormat(i18n.language, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      ...(when.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
    }).format(when);
  };

  return (
    <Page>
      <PageHeader about={t('audit.about')} title={t('audit.title')} />
      <RetentionSetting about={t('admin.auditRetentionAbout')} setting="auditRetentionDays" />
      <PageSection>
        <div className="mt-6 flex flex-wrap items-end gap-3">
          <div className="w-64">
            <Select
              label={t('audit.kind')}
              onChange={(event) =>
                setAction(event.target.value === '' ? null : (event.target.value as AuditAction))
              }
              size="sm"
              value={action ?? ''}
            >
              <option value="">{t('audit.everything')}</option>
              {AUDIT_ACTIONS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`audit.action.${kind}`)}
                </option>
              ))}
            </Select>
          </div>
          {person !== null && (
            <button
              className="h-8 rounded-full bg-accent/15 px-3 text-sm text-accent hover:bg-accent/25 focus-visible:outline-2 focus-visible:outline-accent"
              onClick={() => setPerson(null)}
              type="button"
            >
              {t('audit.onlyPerson', { name: person.name })} ×
            </button>
          )}
        </div>

        {audit.isPending && <InlineLoading />}
        {audit.isError && <QueryError error={audit.error} onRetry={() => void audit.refetch()} />}
        {audit.isSuccess && events.length === 0 && <EmptySlip>{t('audit.none')}</EmptySlip>}
        {events.length > 0 && (
          <div aria-label={t('audit.title')} role="group">
            {byDay(events, (event) => event.createdAt, now).map((day) => (
              <AuditDay
                events={day.items}
                key={day.items[0]?.id}
                name={formatDay(day.when)}
                names={namesById}
                onSelectPerson={setPerson}
              />
            ))}
          </div>
        )}
        {audit.hasNextPage && (
          <div className="mt-4">
            <Button
              disabled={audit.isFetchingNextPage}
              onClick={() => void audit.fetchNextPage()}
              size="sm"
            >
              {t('audit.more')}
            </Button>
          </div>
        )}
      </PageSection>
    </Page>
  );
};

const AuditDay = ({
  name,
  events,
  names,
  onSelectPerson,
}: {
  name: string;
  events: AuditEvent[];
  names: Readonly<Record<string, string>>;
  onSelectPerson: (person: Person) => void;
}) => {
  const { t, i18n } = useTranslation();
  const headingId = useId();
  const timeFormatter = new Intl.DateTimeFormat(i18n.language, { timeStyle: 'short' });
  const dateFormatter = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' });

  return (
    <section className="mt-7">
      <h2 className="text-sm font-semibold" id={headingId}>
        {name}
      </h2>
      <ul aria-labelledby={headingId} className="mt-1.5 divide-y divide-border">
        {events.map((event) => {
          const details = auditDetails(event, names, t, dateFormatter);
          return (
            <li className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2.5" key={event.id}>
              <time
                className="w-20 shrink-0 text-sm tabular-nums text-foreground-muted"
                dateTime={event.createdAt}
              >
                {timeFormatter.format(new Date(event.createdAt))}
              </time>
              <span className="text-sm">{t(`audit.action.${event.action}`)}</span>
              {event.actor === null ? (
                <span className="text-sm text-foreground-muted">{t('audit.nobody')}</span>
              ) : (
                <button
                  className="text-sm text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                  onClick={() => {
                    if (event.actor !== null) onSelectPerson(event.actor);
                  }}
                  type="button"
                >
                  {event.actor.name}
                </button>
              )}
              {event.ipAddress !== null && (
                <span className="font-mono text-xs text-foreground-muted">{event.ipAddress}</span>
              )}
              {details.length > 0 && (
                <dl className="flex basis-full flex-wrap gap-x-4 gap-y-0.5 text-xs sm:pl-23">
                  {details.map((detail) => (
                    <div className="flex min-w-0 gap-1.5" key={detail.key}>
                      <dt className="shrink-0 text-foreground-muted">{detail.label}</dt>
                      <dd className="truncate">{detail.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};
