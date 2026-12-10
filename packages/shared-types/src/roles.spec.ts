import { describe, expect, it } from 'vitest';
import {
  canCreateWorkspace,
  hasWorkspaceRole,
  resolveEffectiveRole,
  WORKSPACE_ROLES,
  WORKSPACE_ROLE_RANK,
} from './roles.js';

describe('resolveEffectiveRole', () => {
  it('returns null when the user has no access at all', () => {
    expect(resolveEffectiveRole([])).toBeNull();
  });

  it('returns the single role when access comes from one source', () => {
    expect(resolveEffectiveRole(['commenter'])).toBe('commenter');
  });

  it('grants the most permissive role across direct and group access', () => {
    expect(resolveEffectiveRole(['viewer', 'editor', 'commenter'])).toBe('editor');
  });

  it('is independent of the order the sources are resolved in', () => {
    expect(resolveEffectiveRole(['owner', 'viewer'])).toBe('owner');
    expect(resolveEffectiveRole(['viewer', 'owner'])).toBe('owner');
  });

  it('never downgrades a direct role because a group grants less', () => {
    expect(resolveEffectiveRole(['editor', 'viewer', 'viewer'])).toBe('editor');
  });
});

describe('hasWorkspaceRole', () => {
  it('accepts an exact match', () => {
    expect(hasWorkspaceRole('editor', 'editor')).toBe(true);
  });

  it('accepts a more permissive role', () => {
    expect(hasWorkspaceRole('owner', 'commenter')).toBe(true);
  });

  it('rejects a less permissive role', () => {
    expect(hasWorkspaceRole('viewer', 'commenter')).toBe(false);
  });

  it('lets a commenter comment but not edit', () => {
    expect(hasWorkspaceRole('commenter', 'commenter')).toBe(true);
    expect(hasWorkspaceRole('commenter', 'editor')).toBe(false);
  });
});

describe('WORKSPACE_ROLE_RANK', () => {
  it('assigns a distinct rank to every role', () => {
    const ranks = WORKSPACE_ROLES.map((role) => WORKSPACE_ROLE_RANK[role]);
    expect(new Set(ranks).size).toBe(WORKSPACE_ROLES.length);
  });

  it('orders viewer below commenter below editor below owner', () => {
    const { viewer, commenter, editor, owner } = WORKSPACE_ROLE_RANK;
    expect(viewer).toBeLessThan(commenter);
    expect(commenter).toBeLessThan(editor);
    expect(editor).toBeLessThan(owner);
  });
});

describe('canCreateWorkspace', () => {
  it('allows super admins and global owners', () => {
    expect(canCreateWorkspace('super_admin')).toBe(true);
    expect(canCreateWorkspace('owner')).toBe(true);
  });

  it('denies plain members, who can only be invited to existing workspaces', () => {
    expect(canCreateWorkspace('member')).toBe(false);
  });
});
