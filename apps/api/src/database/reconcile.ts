import { createBoardDoc } from '@moodynote/board-doc';
import { newBoardId } from '@moodynote/shared-types';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as Y from 'yjs';

export const reconcileWorkspaceRoots = async (databaseUrl: string): Promise<number> => {
  const client = postgres(databaseUrl, { max: 1, onnotice: () => undefined });
  const db = drizzle(client);

  try {
    const rows = await db.execute<{ id: string; name: string }>(sql`
      select w.id, w.name from workspaces w
      where w.deleted_at is null
        and not exists (
          select 1 from boards b
          where b.workspace_id = w.id and b.parent_board_id is null and b.deleted_at is null
        )
    `);

    const rootlessWorkspaces = [...rows];
    for (const workspace of rootlessWorkspaces) {
      const boardId = newBoardId();
      const doc = createBoardDoc(boardId);
      const state = Buffer.from(Y.encodeStateAsUpdate(doc));
      const stateVector = Buffer.from(Y.encodeStateVector(doc));

      await db.execute(sql`
        with created as (
          insert into boards (id, workspace_id, parent_board_id, title)
          values (${boardId}, ${workspace.id}, null, ${workspace.name})
          returning id
        )
        insert into board_documents (board_id, state, state_vector)
        select id, ${state}, ${stateVector} from created
      `);
    }

    return rootlessWorkspaces.length;
  } finally {
    await client.end({ timeout: 5 });
  }
};
