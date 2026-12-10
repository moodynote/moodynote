import {
  assetIdSchema,
  boardIdSchema,
  workspaceIdSchema,
  type WorkspaceId,
  type WorkspaceRole,
} from '@moodynote/shared-types';
import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionService } from '../../modules/permission/permission.service';
import { WorkspaceNotFoundError } from '../errors/app-error';
import { AuthenticationRequiredError } from '../errors/app-error';
import {
  REQUIRED_WORKSPACE_ROLE_KEY,
  type WorkspaceAwareRequest,
} from '../decorators/workspace.decorators';

@Injectable()
export class WorkspaceRoleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissions: PermissionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRole = this.reflector.getAllAndOverride<WorkspaceRole | undefined>(
      REQUIRED_WORKSPACE_ROLE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requiredRole) return true;

    const request = context.switchToHttp().getRequest<WorkspaceAwareRequest>();
    const claims = request.user;
    if (!claims) throw new AuthenticationRequiredError();

    const workspaceId = await this.locateWorkspace(request);
    if (workspaceId === null) {
      // Malformed and unknown ids get one answer, so a guesser learns nothing about valid ones.
      throw new WorkspaceNotFoundError();
    }

    request.workspaceAccess = await this.permissions.requireRole(
      claims.sub,
      claims.gr,
      workspaceId,
      requiredRole,
    );

    return true;
  }

  private async locateWorkspace(request: WorkspaceAwareRequest): Promise<WorkspaceId | null> {
    const fromPath = workspaceIdSchema.safeParse(request.params.workspaceId);
    if (fromPath.success) return fromPath.data;

    const fromBoard = boardIdSchema.safeParse(request.params.boardId);
    if (fromBoard.success) return this.permissions.workspaceOfBoard(fromBoard.data);

    const fromAsset = assetIdSchema.safeParse(request.params.assetId);
    if (fromAsset.success) return this.permissions.workspaceOfAsset(fromAsset.data);

    const fromQuery = workspaceIdSchema.safeParse(request.query.workspaceId);
    if (fromQuery.success) return fromQuery.data;

    const body: unknown = request.body;
    if (typeof body !== 'object' || body === null) return null;

    if ('workspaceId' in body) {
      const fromBody = workspaceIdSchema.safeParse(body.workspaceId);
      if (fromBody.success) return fromBody.data;
    }

    if ('parentBoardId' in body) {
      const fromParent = boardIdSchema.safeParse(body.parentBoardId);
      if (fromParent.success) return this.permissions.workspaceOfBoard(fromParent.data);
    }

    return null;
  }
}
