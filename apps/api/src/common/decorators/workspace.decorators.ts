import type { EffectiveAccess, WorkspaceRole } from '@moodynote/shared-types';
import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { AuthenticatedRequest } from './auth.decorators';

export const REQUIRED_WORKSPACE_ROLE_KEY = 'moodynote:requiredWorkspaceRole';

export const RequireWorkspaceRole = (role: WorkspaceRole) =>
  SetMetadata(REQUIRED_WORKSPACE_ROLE_KEY, role);

export type WorkspaceAwareRequest = AuthenticatedRequest & { workspaceAccess?: EffectiveAccess };

export const WorkspaceAccess = createParamDecorator(
  (_data: unknown, context: ExecutionContext): EffectiveAccess => {
    const request = context.switchToHttp().getRequest<WorkspaceAwareRequest>();
    if (!request.workspaceAccess) {
      throw new Error('@WorkspaceAccess() used on a route without @RequireWorkspaceRole()');
    }
    return request.workspaceAccess;
  },
);
