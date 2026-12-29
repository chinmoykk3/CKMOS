import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthActor, CkmosPermission } from './rbac.policy';

export const IS_PUBLIC_KEY = 'ckmos:isPublic';
export const REQUIRED_PERMISSIONS_KEY = 'ckmos:requiredPermissions';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const RequirePermissions = (...permissions: CkmosPermission[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);

export const CurrentActor = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthActor | undefined => {
    const req = ctx.switchToHttp().getRequest<{ actor?: AuthActor }>();
    return req.actor;
  },
);
