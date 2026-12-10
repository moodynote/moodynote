import {
  mentionsOf,
  settleMentions,
  type BoardId,
  type CommentBody,
  type MentionChar,
} from '@moodynote/shared-types';
import { Injectable } from '@nestjs/common';
import { BoardRepository } from '../board/board.repository';
import { PermissionRepository } from '../permission/permission.repository';
import { WorkspaceRepository } from '../workspace/workspace.repository';

@Injectable()
export class CommentMentions {
  constructor(
    private readonly permissions: PermissionRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly boards: BoardRepository,
  ) {}

  async settle(boardId: BoardId, body: CommentBody): Promise<CommentBody> {
    const mentions = mentionsOf(body);
    if (mentions.length === 0) return body;

    const workspaceId = await this.permissions.findWorkspaceIdOfBoard(boardId);
    if (workspaceId === null) return settleMentions(body, () => null);

    const hasMention = (char: MentionChar) =>
      mentions.some((mention) => mention.attrs.mentionSuggestionChar === char);
    const [people, workspaceBoards] = await Promise.all([
      hasMention('@') ? this.workspaces.listAccess(workspaceId) : Promise.resolve([]),
      hasMention('#') ? this.boards.listByWorkspace(workspaceId) : Promise.resolve([]),
    ]);
    const names = new Map<string, string>(
      people.map((person) => [person.userId, person.displayName]),
    );
    const titles = new Map<string, string>(workspaceBoards.map((board) => [board.id, board.title]));

    return settleMentions(body, (char, id) => (char === '@' ? names : titles).get(id) ?? null);
  }
}
