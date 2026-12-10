import { assetIdsOf, elementCount, systemTemplate, templateOf } from '@moodynote/board-doc';
import {
  assetIdSchema,
  newTemplateId,
  systemTemplateSchema,
  type BoardTemplate,
  type BoardTemplateCreate,
  type TemplateId,
  type TemplateRef,
  type UserId,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { Injectable } from '@nestjs/common';
import * as Y from 'yjs';
import { TemplateEmptyError, TemplateNotFoundError } from '../../common/errors/app-error';
import { TemplateRepository, type TemplateEntry } from './template.repository';

@Injectable()
export class TemplateService {
  constructor(private readonly templates: TemplateRepository) {}

  async list(workspaceId: WorkspaceId): Promise<BoardTemplate[]> {
    return (await this.templates.list(workspaceId)).map(toTemplate);
  }

  async create(
    workspaceId: WorkspaceId,
    userId: UserId,
    input: BoardTemplateCreate,
    bytes: Uint8Array,
  ): Promise<BoardTemplate> {
    const sentDoc = new Y.Doc();
    try {
      Y.applyUpdate(sentDoc, bytes);
    } catch {
      throw new TemplateEmptyError();
    }
    const doc = templateOf(sentDoc);
    if (elementCount(doc) === 0) throw new TemplateEmptyError();

    const namedAssetIds = assetIdsOf(doc).filter((id) => assetIdSchema.safeParse(id).success);
    const row = await this.templates.insert({
      id: newTemplateId(),
      workspaceId,
      name: input.name,
      kind: input.kind,
      state: Y.encodeStateAsUpdate(doc),
      assetIds: await this.templates.filterWorkspaceAssetIds(workspaceId, namedAssetIds),
      createdBy: userId,
    });
    return toTemplate(row);
  }

  async rename(workspaceId: WorkspaceId, id: TemplateId, name: string): Promise<BoardTemplate> {
    const row = await this.templates.rename(workspaceId, id, name);
    if (row === null) throw new TemplateNotFoundError(id);
    return toTemplate(row);
  }

  async remove(workspaceId: WorkspaceId, id: TemplateId): Promise<void> {
    if (!(await this.templates.remove(workspaceId, id))) throw new TemplateNotFoundError(id);
  }

  async stateOf(workspaceId: WorkspaceId, id: TemplateId): Promise<Uint8Array> {
    const row = await this.templates.find(workspaceId, id);
    if (row === null) throw new TemplateNotFoundError(id);
    return row.state;
  }

  async contentOf(workspaceId: WorkspaceId, ref: TemplateRef): Promise<Y.Doc> {
    const parsedSystemTemplate = systemTemplateSchema.safeParse(ref);
    if (parsedSystemTemplate.success) return systemTemplate(parsedSystemTemplate.data);

    const row = await this.templates.find(workspaceId, ref);
    if (row === null) throw new TemplateNotFoundError(ref);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, row.state);
    return doc;
  }
}

const toTemplate = (row: TemplateEntry): BoardTemplate => ({
  id: row.id as TemplateId,
  workspaceId: row.workspaceId as WorkspaceId,
  name: row.name,
  kind: row.kind,
  createdAt: row.createdAt.toISOString(),
});
