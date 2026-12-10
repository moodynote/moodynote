import { createBoardDoc, fillFromTemplate, noteMentions, project } from '@moodynote/board-doc';
import {
  newBoardId,
  type Board,
  type BoardBreadcrumbEntry,
  type BoardCard,
  type BoardCreate,
  type BoardDeletionImpact,
  type BoardId,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { Injectable, Logger } from '@nestjs/common';
import * as Y from 'yjs';
import { BoardNotFoundError, BoardRootImmutableError } from '../../common/errors/app-error';
import { requestContext } from '../../common/request-context';
import type { BoardRow } from '../../database/schema';
import { NotificationService } from '../notification/notification.service';
import { RealtimeNotifier } from '../realtime/realtime-notifier';
import { TemplateService } from '../template/template.service';
import { BoardRepository } from './board.repository';
import { AuditService } from '../audit/audit.service';

export type BoardDocumentState = {
  state: Uint8Array;
  stateVector: Uint8Array;
};

@Injectable()
export class BoardService {
  private readonly logger = new Logger(BoardService.name);

  constructor(
    private readonly boards: BoardRepository,
    private readonly realtime: RealtimeNotifier,
    private readonly notifications: NotificationService,
    private readonly audit: AuditService,
    private readonly templates: TemplateService,
  ) {}

  async create(input: BoardCreate): Promise<Board> {
    const parent = await this.boards.findById(input.parentBoardId);
    if (!parent) throw new BoardNotFoundError(input.parentBoardId);
    const workspaceId = parent.workspaceId as WorkspaceId;

    const id = newBoardId();
    const doc = createBoardDoc(id);
    if (input.template !== undefined) {
      fillFromTemplate(doc, await this.templates.contentOf(workspaceId, input.template));
    }
    const row = await this.boards.create(
      id,
      workspaceId,
      input.parentBoardId,
      input.title,
      Y.encodeStateAsUpdate(doc),
      Y.encodeStateVector(doc),
    );
    if (input.template !== undefined) await this.projectDocument(id, doc);

    await this.notifyBoardsChanged(workspaceId);
    return toBoard(row);
  }

  async findById(id: BoardId): Promise<Board> {
    return toBoard(await this.require(id));
  }

  async listByWorkspace(workspaceId: WorkspaceId): Promise<Board[]> {
    return (await this.boards.listByWorkspace(workspaceId)).map(toBoard);
  }

  async update(
    id: BoardId,
    patch: { title?: string; icon?: string | null; iconColor?: string | null; tags?: string[] },
  ): Promise<Board> {
    const current = await this.require(id);
    if (patch.title !== undefined || patch.tags !== undefined) this.assertNotRoot(current);

    const row = await this.boards.update(id, patch);
    if (!row) throw new BoardNotFoundError(id);
    await this.notifyBoardsChanged(row.workspaceId as WorkspaceId);
    return toBoard(row);
  }

  // Root first, this board last.
  async breadcrumb(id: BoardId): Promise<BoardBreadcrumbEntry[]> {
    await this.require(id);
    return this.boards.findAncestry(id);
  }

  async cards(id: BoardId): Promise<BoardCard[]> {
    await this.require(id);
    return (await this.boards.cards(id)).map(({ searchText, updatedAt, tags, ...card }) => ({
      ...card,
      id: card.id as BoardCard['id'],
      parentElementId: card.parentElementId as BoardCard['parentElementId'],
      linkedBoardId: card.linkedBoardId as BoardCard['linkedBoardId'],
      tags: tags ?? [],
      text: searchText ?? '',
      updatedAt: updatedAt.toISOString(),
    }));
  }

  async deletionImpact(id: BoardId): Promise<BoardDeletionImpact> {
    await this.require(id);
    return this.boards.measureSubtree(id);
  }

  async remove(id: BoardId): Promise<void> {
    const current = await this.require(id);
    this.assertNotRoot(current);
    const boardIdsBeforeDelete = await this.boardIdsOf(current.workspaceId as WorkspaceId);
    await this.boards.softDeleteSubtree(id, requestContext().userId);
    await this.realtime.boardsChanged(current.workspaceId as WorkspaceId, boardIdsBeforeDelete);
    await this.audit.record('board.deleted', {
      targetType: 'board',
      targetId: id,
      metadata: { title: current.title, workspaceId: current.workspaceId },
    });
  }

  async loadDocument(id: BoardId): Promise<BoardDocumentState> {
    await this.require(id);
    const document = await this.boards.findDocument(id);
    if (!document) throw new BoardNotFoundError(id);

    return { state: document.state, stateVector: document.stateVector };
  }

  // The update is merged onto the stored state. Replacing it would drop a concurrent client's save.
  async applyUpdate(id: BoardId, update: Uint8Array): Promise<BoardDocumentState> {
    const board = await this.require(id);

    const stored = await this.boards.findDocument(id);
    if (!stored) throw new BoardNotFoundError(id);

    const doc = new Y.Doc();
    Y.applyUpdate(doc, stored.state);
    Y.applyUpdate(doc, update);

    const state = Y.encodeStateAsUpdate(doc);
    const stateVector = Y.encodeStateVector(doc);
    await this.boards.saveDocument(id, state, stateVector);

    await this.projectDocument(id, doc);
    await this.notifyMentions(board, doc);

    return { state, stateVector };
  }

  private async notifyMentions(board: BoardRow, doc: Y.Doc): Promise<void> {
    try {
      await this.notifications.notesSaved({
        workspaceId: board.workspaceId as WorkspaceId,
        boardId: board.id as BoardId,
        boardTitle: board.title,
        mentions: noteMentions(doc),
      });
    } catch (error) {
      this.logger.warn({ boardId: board.id, error: String(error) }, 'Note mentions not told');
    }
  }

  private async projectDocument(id: BoardId, doc: Y.Doc): Promise<void> {
    const projected = project(doc);

    if (projected.rejected.length > 0) {
      this.logger.warn(
        { boardId: id, rejected: projected.rejected },
        'Elements rejected during projection',
      );
    }

    await this.boards.replaceProjection(id, projected.elements);
  }

  private async notifyBoardsChanged(workspaceId: WorkspaceId): Promise<void> {
    await this.realtime.boardsChanged(workspaceId, await this.boardIdsOf(workspaceId));
  }

  private async boardIdsOf(workspaceId: WorkspaceId): Promise<BoardId[]> {
    return (await this.boards.listByWorkspace(workspaceId)).map((row) => row.id as BoardId);
  }

  private async require(id: BoardId): Promise<BoardRow> {
    const row = await this.boards.findById(id);
    if (!row) throw new BoardNotFoundError(id);
    return row;
  }

  private assertNotRoot(row: BoardRow): void {
    if (row.parentBoardId === null) throw new BoardRootImmutableError(row.id);
  }
}

const toBoard = (row: BoardRow): Board => ({
  id: row.id as BoardId,
  workspaceId: row.workspaceId as WorkspaceId,
  parentBoardId: (row.parentBoardId as BoardId | null) ?? null,
  title: row.title,
  icon: row.icon,
  iconColor: row.iconColor,
  thumbnailVersion: row.thumbnailVersion,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  tags: row.tags,
});
