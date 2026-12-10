import type { Notification, NotificationKind } from '@moodynote/shared-types';
import type { NotificationRow } from '../../database/schema';
import type { MailMessage } from '../mail/mail.service';
import { localTime, NotificationEmailer } from './notification-emailer';
import type { DigestReader, UnsentNotification } from './notification.repository';

const ADA = '01a03f32-0000-7000-8000-0000000000a1';
const WORKSPACE = '01a03f32-0000-7000-8000-0000000000f1';
const BOARD = '01a03f32-0000-7000-8000-000000000001';
const CARD = '01a03f32-0000-7000-8000-0000000000c1';

const row = (id: string, overrides: Partial<NotificationRow> = {}): NotificationRow => ({
  id,
  userId: ADA,
  type: 'mention',
  payload: {
    kind: 'mention',
    source: 'comment',
    actorId: null,
    commentId: null,
    excerpt: `quote ${id}`,
    workspaceId: WORKSPACE,
    boardId: BOARD,
    boardTitle: 'Moodboard',
    elementId: CARD,
  } as NotificationRow['payload'],
  readAt: null,
  emailedAt: null,
  createdAt: new Date('2026-11-13T09:00:00Z'),
  ...overrides,
});

const setUp = (input: {
  due?: UnsentNotification[];
  unsent?: NotificationRow[];
  readers?: DigestReader[];
  sender?: 'none' | 'fails';
}) => {
  const sent: MailMessage[] = [];
  const marked: string[][] = [];
  const digests: string[] = [];
  const emailer = new NotificationEmailer(
    {
      tryRunExclusively: async (round: () => Promise<void>) => {
        await round();
        return true;
      },
      letGoUnsent: () => Promise.resolve(),
      unsentImmediate: () => Promise.resolve(input.due ?? []),
      unsentOf: (_user: string, kinds: NotificationKind[]) =>
        Promise.resolve((input.unsent ?? []).filter((each) => kinds.includes(each.type))),
      digestReaders: () => Promise.resolve(input.readers ?? []),
      markEmailed: (ids: string[]) => {
        marked.push([...ids]);
        return Promise.resolve();
      },
      markDigestSent: (userId: string) => {
        digests.push(userId);
        return Promise.resolve();
      },
    } as never,
    {
      describe: (rows: NotificationRow[]) =>
        Promise.resolve(
          rows.map(
            (each): Notification =>
              ({
                id: each.id,
                createdAt: each.createdAt.toISOString(),
                readAt: null,
                actor: { id: ADA, name: 'Bo', avatarUrl: null },
                boardTitle: 'Moodboard',
                payload: each.payload,
              }) as Notification,
          ),
        ),
    } as never,
    {
      sender: () =>
        Promise.resolve(
          input.sender === 'none'
            ? null
            : {
                instanceName: 'Studio',
                send: (message: MailMessage) => {
                  if (input.sender === 'fails') return Promise.reject(new Error('refused'));
                  sent.push(message);
                  return Promise.resolve();
                },
              },
        ),
    } as never,
    { NODE_ENV: 'test', PUBLIC_URL: 'https://moody.example' } as never,
  );
  return { emailer, sent, marked, digests };
};

const unsent = (notificationRow: NotificationRow): UnsentNotification => ({
  ...notificationRow,
  email: 'ada@example.com',
});

describe('the time where someone is', () => {
  it('reads the date and hour in their zone, and an unknown zone as UTC', () => {
    const at = new Date('2026-11-13T07:30:00Z');

    expect(localTime(at, 'Europe/Rome')).toEqual({ date: '2026-11-13', hour: 8 });
    expect(localTime(at, 'America/New_York')).toEqual({ date: '2026-11-13', hour: 2 });
    expect(localTime(at, 'Nowhere/Else')).toEqual({ date: '2026-11-13', hour: 7 });
    expect(localTime(at, null)).toEqual({ date: '2026-11-13', hour: 7 });
  });
});

describe('a round of immediate email', () => {
  it('sends what is due with what came since, in one email, and marks them all', async () => {
    const due = row('n-1');
    const fresh = row('n-2', { createdAt: new Date('2026-11-13T09:04:00Z') });
    const { emailer, sent, marked } = setUp({ due: [unsent(due)], unsent: [due, fresh] });

    await emailer.round(new Date('2026-11-13T09:06:00Z'));

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'ada@example.com', subject: '2 new notifications' });
    expect(sent[0]?.text).toContain('quote n-1');
    expect(sent[0]?.text).toContain('quote n-2');
    expect(marked).toEqual([['n-1', 'n-2']]);
  });

  it('sends nothing for what was seen in the bell meanwhile, and lets it go', async () => {
    const seen = row('n-1', { readAt: new Date('2026-11-13T09:02:00Z') });
    const { emailer, sent, marked } = setUp({ due: [unsent(seen)], unsent: [seen] });

    await emailer.round(new Date('2026-11-13T09:06:00Z'));

    expect(sent).toEqual([]);
    expect(marked).toEqual([['n-1']]);
  });

  it('sends and marks nothing while no mail server is set up', async () => {
    const due = row('n-1');
    const { emailer, sent, marked } = setUp({ due: [unsent(due)], unsent: [due], sender: 'none' });

    await emailer.round(new Date('2026-11-13T09:06:00Z'));

    expect(sent).toEqual([]);
    expect(marked).toEqual([]);
  });

  it('keeps for the next round what the server refused', async () => {
    const due = row('n-1');
    const { emailer, marked } = setUp({ due: [unsent(due)], unsent: [due], sender: 'fails' });

    await emailer.round(new Date('2026-11-13T09:06:00Z'));

    expect(marked).toEqual([]);
  });
});

describe('the morning summary', () => {
  const reader = (sentAt: Date | null): DigestReader => ({
    userId: ADA,
    email: 'ada@example.com',
    timeZone: 'Europe/Rome',
    digestSentAt: sentAt,
    kinds: ['mention'],
  });

  it('waits for eight where the person is', async () => {
    const { emailer, sent, digests } = setUp({ readers: [reader(null)], unsent: [row('n-1')] });

    // 07:59 in Rome.
    await emailer.round(new Date('2026-11-13T06:59:00Z'));

    expect(sent).toEqual([]);
    expect(digests).toEqual([]);
  });

  it('comes once that day, with what is unread', async () => {
    const { emailer, sent, marked, digests } = setUp({
      readers: [reader(null)],
      unsent: [row('n-1'), row('n-2', { readAt: new Date('2026-11-13T05:00:00Z') })],
    });

    await emailer.round(new Date('2026-11-13T07:05:00Z'));

    expect(sent.map((message) => message.subject)).toEqual(['Daily summary: 1 notification']);
    expect(marked).toEqual([['n-1', 'n-2']]);
    expect(digests).toEqual([ADA]);
  });

  it('does not come twice the same day', async () => {
    const { emailer, sent } = setUp({
      readers: [reader(new Date('2026-11-13T07:05:00Z'))],
      unsent: [row('n-1')],
    });

    await emailer.round(new Date('2026-11-13T15:00:00Z'));

    expect(sent).toEqual([]);
  });
});
