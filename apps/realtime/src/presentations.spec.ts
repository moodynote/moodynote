import type { Connection, Document } from '@hocuspocus/server';
import { describe, expect, it } from 'vitest';
import type { ConnectionContext } from './board-hooks';
import { createPresentations } from './presentations';

const ART_WORKSPACE = '44444444-4444-4444-8444-444444444444';
const OTHER_WORKSPACE = '55555555-5555-4555-8555-555555555555';
const ROOT = '11111111-1111-4111-8111-111111111111';
const SKETCHES = '11111111-1111-4111-8111-111111111112';
const ANNA = '22222222-2222-4222-8222-222222222222';
const BRUNO = '33333333-3333-4333-8333-333333333333';

type FakeConnection = Connection & { heard: string[] };
type FakeDocument = Document & { told: string[]; connections: FakeConnection[] };

const connection = (userId: string, workspaceId: string): FakeConnection => {
  const heard: string[] = [];
  return {
    heard,
    context: { role: 'editor', userId, workspaceId } satisfies ConnectionContext,
    sendStateless: (payload: string) => heard.push(payload),
  } as unknown as FakeConnection;
};

const board = (name: string, connections: FakeConnection[]): FakeDocument => {
  const told: string[] = [];
  return {
    name,
    told,
    connections,
    getConnections: () => connections,
    broadcastStateless: (payload: string) => told.push(payload),
  } as unknown as FakeDocument;
};

const setUp = () => {
  const anna = connection(ANNA, ART_WORKSPACE);
  const bruno = connection(BRUNO, ART_WORKSPACE);
  const stranger = connection(BRUNO, OTHER_WORKSPACE);
  const root = board(ROOT, [anna]);
  const sketches = board(SKETCHES, [bruno]);
  const elsewhere = board('elsewhere', [stranger]);
  const documents = [root, sketches, elsewhere];
  const pending: (() => void)[] = [];
  const presentations = createPresentations({
    documents: () => documents,
    later: (run) => pending.push(run),
  });
  return { presentations, anna, bruno, root, sketches, elsewhere, pending };
};

const presentation = (presenterId: string | null, boardId: string | null) =>
  JSON.stringify({ type: 'presentation', workspaceId: ART_WORKSPACE, presenterId, boardId });

describe('presentations', () => {
  it('tell every board of the workspace who presents and where, and no other workspace', () => {
    const { presentations, anna, root, sketches, elsewhere } = setUp();

    presentations.stateless(root, anna, JSON.stringify({ type: 'present', on: true }));

    expect(root.told).toEqual([presentation(ANNA, ROOT)]);
    expect(sketches.told).toEqual([presentation(ANNA, ROOT)]);
    expect(elsewhere.told).toEqual([]);
  });

  it('follow the presenter into another board, and tell a screen that opens later', () => {
    const { presentations, anna, root, sketches } = setUp();
    presentations.stateless(root, anna, JSON.stringify({ type: 'present', on: true }));

    presentations.stateless(sketches, anna, JSON.stringify({ type: 'present', on: true }));
    expect(root.told.at(-1)).toBe(presentation(ANNA, SKETCHES));

    const late = connection(BRUNO, ART_WORKSPACE);
    presentations.connected(late, SKETCHES);
    expect(late.heard).toEqual([presentation(ANNA, SKETCHES)]);

    const unrelated = connection(BRUNO, OTHER_WORKSPACE);
    presentations.connected(unrelated, 'elsewhere');
    expect(unrelated.heard).toEqual([
      JSON.stringify({
        type: 'presentation',
        workspaceId: OTHER_WORKSPACE,
        presenterId: null,
        boardId: null,
      }),
    ]);
  });

  it('end only when the presenter says so, never when someone else does', () => {
    const { presentations, anna, bruno, root, sketches } = setUp();
    presentations.stateless(root, anna, JSON.stringify({ type: 'present', on: true }));

    presentations.stateless(sketches, bruno, JSON.stringify({ type: 'present', on: false }));
    expect(sketches.told).toHaveLength(1);

    presentations.stateless(root, anna, JSON.stringify({ type: 'present', on: false }));
    expect(sketches.told.at(-1)).toBe(presentation(null, null));
  });

  it('end after the grace when the presenter is on no board, and not while they walk between two', () => {
    const { presentations, anna, root, sketches, pending } = setUp();
    presentations.stateless(root, anna, JSON.stringify({ type: 'present', on: true }));

    presentations.disconnected(anna.context as ConnectionContext);
    pending.shift()?.();
    expect(sketches.told).toHaveLength(1);

    root.connections.length = 0;
    presentations.disconnected(anna.context as ConnectionContext);
    pending.shift()?.();
    expect(sketches.told.at(-1)).toBe(presentation(null, null));
  });

  it('say on the other boards of the workspace who has just opened which board', () => {
    const { presentations, root, sketches, elsewhere } = setUp();

    presentations.connected(connection(ANNA, ART_WORKSPACE), SKETCHES);

    expect(root.told).toEqual([JSON.stringify({ type: 'moved', userId: ANNA, boardId: SKETCHES })]);
    expect(sketches.told).toEqual([]);
    expect(elsewhere.told).toEqual([]);
  });

  it('ignore what it cannot read', () => {
    const { presentations, anna, root, sketches } = setUp();

    presentations.stateless(root, anna, 'not json');
    presentations.stateless(root, anna, JSON.stringify({ type: 'present' }));
    presentations.stateless(root, anna, JSON.stringify({ type: 'present', on: 'yes' }));

    expect(root.told).toEqual([]);
    expect(sketches.told).toEqual([]);
  });
});
