import { commentTextOf, type AssetMimeType, type UserId } from '@moodynote/shared-types';
import { Injectable, Logger } from '@nestjs/common';
import type { Readable, Writable } from 'node:stream';
import { UserNotFoundError } from '../../common/errors/app-error';
import { StorageService } from '../../storage/storage.service';
import { AvatarService } from '../asset/avatar.service';
import { AuditService } from '../audit/audit.service';
import { UserRepository } from '../user/user.repository';
import { AccountRepository } from './account.repository';
import { safeName, UniqueNames } from './entry-names';
import { ZipStream } from './zip-stream';

const EXTENSIONS_BY_MIME_TYPE: Partial<Record<AssetMimeType, readonly string[]>> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/gif': ['.gif'],
  'image/webp': ['.webp'],
  'image/avif': ['.avif'],
  'image/x-icon': ['.ico'],
  'application/pdf': ['.pdf'],
  'video/mp4': ['.mp4'],
};

type ExportPlan = Awaited<ReturnType<AccountExportService['plan']>>;

@Injectable()
export class AccountExportService {
  private readonly logger = new Logger(AccountExportService.name);

  constructor(
    private readonly users: UserRepository,
    private readonly accounts: AccountRepository,
    private readonly avatars: AvatarService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  async plan(userId: UserId) {
    const user = await this.users.findById(userId);
    if (!user) throw new UserNotFoundError(userId);

    const [memberships, groups, comments, ownedWorkspaces, uploads] = await Promise.all([
      this.accounts.memberships(userId),
      this.accounts.groups(userId),
      this.accounts.comments(userId),
      this.accounts.ownedWorkspaces(userId),
      this.accounts.uploads(userId),
    ]);
    const workspaces = await Promise.all(
      ownedWorkspaces.map(async (workspace) => ({
        ...workspace,
        boards: await this.accounts.boards(workspace.id),
      })),
    );
    return { user, memberships, groups, comments, workspaces, uploads };
  }

  async write(
    { user, memberships, groups, comments, workspaces, uploads }: ExportPlan,
    output: Writable,
  ) {
    const zip = new ZipStream(output);
    const json = (value: unknown) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);

    await zip.add(
      'profile.json',
      json({
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        firstName: user.firstName,
        lastName: user.lastName,
        handColor: user.handColor,
        palette: user.palette,
        globalRole: user.globalRole,
        timeZone: user.timeZone,
        createdAt: user.createdAt,
        picture: user.avatarVersion === null ? null : 'picture.webp',
      }),
    );
    const picture =
      user.avatarVersion === null
        ? null
        : await this.openOrSkip(() => this.avatars.content(user.id), 'picture');
    if (picture !== null) await zip.add('picture.webp', picture);

    await zip.add('workspaces.json', json({ workspaces: memberships, groups }));
    await zip.add(
      'comments.json',
      json(
        comments.map(({ boardId, boardTitle, elementId, parentCommentId, body, ...comment }) => ({
          id: comment.id,
          board: { id: boardId, title: boardTitle },
          cardId: elementId,
          replyTo: parentCommentId,
          text: commentTextOf(body),
          body,
          resolvedAt: comment.resolvedAt,
          createdAt: comment.createdAt,
          updatedAt: comment.updatedAt,
        })),
      ),
    );

    const folderNames = new UniqueNames();
    const folderNameByWorkspaceId = new Map<string, string>();
    const folderNameOf = (workspaceId: string, workspaceName: string): string => {
      const knownName = folderNameByWorkspaceId.get(workspaceId);
      if (knownName !== undefined) return knownName;
      const folderName = folderNames.take(safeName(workspaceName, 'workspace'));
      folderNameByWorkspaceId.set(workspaceId, folderName);
      return folderName;
    };

    for (const workspace of workspaces) {
      const boardFileNames = new UniqueNames();
      for (const board of workspace.boards) {
        const boardFileName = boardFileNames.take(`${safeName(board.title, 'board')}.json`);
        const cards = await this.accounts.elements(board.id);
        await zip.add(
          `boards/${folderNameOf(workspace.id, workspace.name)}/${boardFileName}`,
          json({ ...board, workspace: { id: workspace.id, name: workspace.name }, cards }),
        );
      }
    }

    const fileNamesByFolder = new Map<string, UniqueNames>();
    for (const upload of uploads) {
      const bytes = await this.openOrSkip(
        () => this.storage.getStream(upload.storageKey),
        upload.id,
      );
      if (bytes === null) continue;
      const folderName = folderNameOf(upload.workspaceId, upload.workspaceName);
      const fileNames = fileNamesByFolder.get(folderName) ?? new UniqueNames();
      fileNamesByFolder.set(folderName, fileNames);
      await zip.add(
        `files/${folderName}/${fileNames.take(fileNameOf(upload))}`,
        bytes,
        upload.createdAt,
      );
    }

    await zip.finish();
    await this.audit.record('auth.data_exported', {
      actorId: user.id as UserId,
      targetType: 'user',
      targetId: user.id,
      metadata: {
        workspaces: workspaces.length,
        files: uploads.length,
      },
    });
  }

  // A file storage cannot open is left out; a stream breaking halfway still breaks the download.
  private async openOrSkip(
    open: () => Promise<Readable>,
    fileLabel: string,
  ): Promise<Readable | null> {
    try {
      return await open();
    } catch (error) {
      this.logger.warn({ err: error, what: fileLabel }, 'A file was left out of a data download');
      return null;
    }
  }
}

export const fileNameOf = (upload: {
  id: string;
  mimeType: AssetMimeType;
  originalFilename: string | null;
}): string => {
  const extensions = EXTENSIONS_BY_MIME_TYPE[upload.mimeType];
  const name = safeName(upload.originalFilename, upload.id);
  if (extensions === undefined) return name;
  const lowerName = name.toLowerCase();
  if (extensions.some((extension) => lowerName.endsWith(extension))) return name;
  const extensionMatch = /\.[a-z0-9]{1,5}$/i.exec(name);
  return `${extensionMatch === null ? name : name.slice(0, extensionMatch.index)}${extensions[0] ?? ''}`;
};
