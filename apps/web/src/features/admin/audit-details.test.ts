import type { AuditEvent, UserId } from '@moodynote/shared-types';
import { beforeAll, describe, expect, it } from 'vitest';
import { i18next, initI18n } from '../../i18n';
import { auditDetails } from './audit-details';

const ADA = '00000000-0000-4000-8000-0000000000a1' as UserId;
const INES = '00000000-0000-4000-8000-0000000000a2';
const SMOKE = '00000000-0000-4000-8000-0000000000b1';
const BOARD = '00000000-0000-4000-8000-0000000000c1';
const GROUP = '00000000-0000-4000-8000-0000000000d1';
const NAMES = { [INES]: 'Ines Marchetti', [SMOKE]: 'Smoke', [BOARD]: 'Autumn', [ADA]: 'Ada' };

const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });

const event = (parts: Partial<AuditEvent>): AuditEvent => ({
  id: '00000000-0000-4000-8000-0000000000f1',
  action: 'auth.signed_in',
  actor: { id: ADA, name: 'Ada' },
  targetType: null,
  targetId: null,
  metadata: {},
  ipAddress: null,
  createdAt: '2026-12-09T10:00:00.000Z',
  ...parts,
});

const readDetails = (parts: Partial<AuditEvent>, names: Record<string, string> = NAMES): string[] =>
  auditDetails(event(parts), names, i18next.t, dateFormat).map(
    (detail) => `${detail.label}: ${detail.value}`,
  );

describe('auditDetails', () => {
  beforeAll(initI18n);

  it('names what an id points at, and what the event is about first', () => {
    expect(
      readDetails({
        action: 'workspace.member_added',
        targetType: 'workspace',
        targetId: SMOKE,
        metadata: { userId: INES, role: 'editor' },
      }),
    ).toEqual(['Workspace: Smoke', 'Person: Ines Marchetti', 'Role: Editor']);
  });

  it('says nothing of whoever did it to themselves', () => {
    expect(readDetails({ action: 'auth.signed_in', targetType: 'user', targetId: ADA })).toEqual(
      [],
    );
    expect(
      readDetails({
        action: 'auth.api_key_created',
        targetType: 'user',
        targetId: ADA,
        metadata: { name: 'CI', scope: 'read' },
      }),
    ).toEqual(['Name: CI', 'Scope: Read']);
  });

  it('names the account an administrator acted on, or a stranger tried', () => {
    expect(
      readDetails({
        action: 'user.created',
        targetType: 'user',
        targetId: INES,
        metadata: { via: 'admin', globalRole: 'member' },
      }),
    ).toEqual(['Account: Ines Marchetti', 'Through: An administrator', 'Role: Member']);
    expect(
      readDetails({
        action: 'auth.sign_in_refused',
        actor: null,
        targetType: 'user',
        targetId: INES,
        metadata: { email: 'ines@example.com' },
      }),
    ).toEqual(['Account: Ines Marchetti', 'Email: ines@example.com']);
  });

  it('keeps the name an event recorded, once, over the one of today', () => {
    expect(
      readDetails({
        action: 'board.deleted',
        targetType: 'board',
        targetId: BOARD,
        metadata: { title: 'Autumn, first draft', workspaceId: SMOKE },
      }),
    ).toEqual(['Board: Autumn, first draft', 'Workspace: Smoke']);
    expect(
      readDetails({
        action: 'webhook.created',
        targetType: 'webhook',
        targetId: '00000000-0000-4000-8000-0000000000e1',
        metadata: {
          workspaceId: SMOKE,
          name: 'Studio chat',
          host: 'chat.example.com',
          format: 'slack',
        },
      }),
    ).toEqual([
      'Webhook: Studio chat',
      'Workspace: Smoke',
      'Server: chat.example.com',
      'Format: Slack',
    ]);
  });

  it('says that what an id pointed at is gone, and never shows the id', () => {
    expect(
      readDetails({
        action: 'workspace.group_removed',
        targetType: 'workspace',
        targetId: SMOKE,
        metadata: { groupId: GROUP },
      }),
    ).toEqual(['Workspace: Smoke', 'Group: Deleted']);
    expect(readDetails({ action: 'group.deleted', targetType: 'group', targetId: GROUP })).toEqual([
      'Group: Deleted',
    ]);
  });

  it('says nothing about a link or the instance, which have no name', () => {
    expect(
      readDetails({
        action: 'share.created',
        targetType: 'share',
        targetId: '00000000-0000-4000-8000-0000000000e2',
        metadata: { boardId: BOARD, password: true, expiresAt: '2027-01-12T09:00:00.000Z' },
      }),
    ).toEqual(['Board: Autumn', 'Password: Yes', 'Expires: Jan 12, 2027']);
    expect(
      readDetails({
        action: 'instance.settings_changed',
        targetType: 'instance',
        metadata: { changed: 'oidcEnabled, registrationEnabled', via: 'setup' },
      }),
    ).toEqual(['Changed: OIDC, Registration', 'Through: First run']);
  });

  it('reads dates, counts, lists and yes or no as words', () => {
    expect(
      readDetails({
        action: 'auth.account_deleted',
        metadata: { goes: '2027-01-08T16:11:32.943Z' },
      }),
    ).toEqual(['Goes: Jan 8, 2027']);
    expect(
      readDetails({ action: 'auth.data_exported', metadata: { workspaces: 2, files: 14 } }),
    ).toEqual(['Workspaces: 2', 'Files: 14']);
    expect(
      readDetails({
        action: 'webhook.updated',
        targetType: 'webhook',
        targetId: '00000000-0000-4000-8000-0000000000e1',
        metadata: {
          workspaceId: SMOKE,
          name: 'Studio chat',
          events: 'board.updated, comment.created',
          paused: false,
        },
      }),
    ).toEqual([
      'Webhook: Studio chat',
      'Workspace: Smoke',
      'Events: Board updated, Comment written',
      'Paused: No',
    ]);
    expect(
      readDetails({
        action: 'auth.sign_in_refused',
        actor: null,
        metadata: { via: 'oidc', reason: 'unverified' },
      }),
    ).toEqual(['Through: OIDC', 'Reason: Email not verified']);
  });

  it('shows what it does not know as the API wrote it, and skips what is empty', () => {
    expect(
      readDetails({
        action: 'user.updated',
        targetType: 'user',
        targetId: INES,
        metadata: { someday: 'a value', globalRole: 'steward', displayName: '', later: null },
      }),
    ).toEqual(['Account: Ines Marchetti', 'someday: a value', 'Role: steward']);
  });
});
