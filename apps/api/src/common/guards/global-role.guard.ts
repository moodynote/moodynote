import { GLOBAL_ROLES, type GlobalRole } from '@moodynote/shared-types';
import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthenticationRequiredError, GlobalRoleInsufficientError } from '../errors/app-error';
import { REQUIRED_GLOBAL_ROLE_KEY, type AuthenticatedRequest } from '../decorators/auth.decorators';

const GLOBAL_ROLE_RANK: Record<GlobalRole, number> = {
  member: 0,
  owner: 1,
  super_admin: 2,
};

@Injectable()
export class GlobalRoleGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRole = this.reflector.getAllAndOverride<GlobalRole | undefined>(
      REQUIRED_GLOBAL_ROLE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requiredRole) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const claims = request.user;
    if (!claims) throw new AuthenticationRequiredError();

    if (!(GLOBAL_ROLES as readonly string[]).includes(claims.gr)) {
      throw new GlobalRoleInsufficientError(requiredRole, 'unknown');
    }

    if (GLOBAL_ROLE_RANK[claims.gr] < GLOBAL_ROLE_RANK[requiredRole]) {
      throw new GlobalRoleInsufficientError(requiredRole, claims.gr);
    }

    return true;
  }
}
