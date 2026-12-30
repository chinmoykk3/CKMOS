import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { RoleTemplate, ScopeType } from '@ckmos/shared-types';
import type { JsonWebKey } from 'node:crypto';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantService } from '../tenancy/tenant.service';
import { IS_PUBLIC_KEY, REQUIRED_PERMISSIONS_KEY } from './auth.decorators';
import { verifyRs256JwtWithJwks } from './jwt-verifier';
import { type AuthActor, type CkmosPermission, hasAllPermissions } from './rbac.policy';
import { isPortalSessionToken, verifyPortalSessionToken } from './session-token';

interface CachedJwks {
  keys: Array<JsonWebKey & { kid?: string }>;
  expiresAt: number;
}

@Injectable()
export class AuthGuard implements CanActivate {
  private jwksCache: CachedJwks | null = null;

  constructor(
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
  ) {}

  private async fetchJwks(issuer: string): Promise<Array<JsonWebKey & { kid?: string }>> {
    const now = Date.now();
    if (this.jwksCache && this.jwksCache.expiresAt > now) {
      return this.jwksCache.keys;
    }
    const jwksUrl =
      this.config.get<string>('OIDC_JWKS_URL') ||
      `${issuer.replace(/\/$/, '')}/protocol/openid-connect/certs`;
    const res = await fetch(jwksUrl);
    if (!res.ok) {
      throw new UnauthorizedException({
        code: 'OIDC_JWKS_UNAVAILABLE',
        message: 'Could not retrieve identity provider signing keys.',
      });
    }
    const body = (await res.json()) as { keys?: Array<JsonWebKey & { kid?: string }> };
    const keys = Array.isArray(body.keys) ? body.keys : [];
    this.jwksCache = { keys, expiresAt: now + 5 * 60 * 1000 };
    return keys;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request & { actor?: AuthActor }>();
    const required =
      this.reflector.getAllAndOverride<CkmosPermission[]>(REQUIRED_PERMISSIONS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    const isProd = process.env.NODE_ENV === 'production';
    const authMode = this.config.get<string>('AUTH_MODE', isProd ? 'oidc' : 'dev-bypass');

    // Strict fail-closed in production: dev-bypass is never honored in NODE_ENV=production.
    if (!isProd && authMode === 'dev-bypass') {
      const devAuthHeader = req.header('authorization') || '';
      const devToken = devAuthHeader.startsWith('Bearer ') ? devAuthHeader.slice(7).trim() : '';

      // When a portal session token is presented, verify signature and STRICTLY enforce RBAC permissions.
      if (devToken) {
        if (!isPortalSessionToken(devToken)) {
          throw new UnauthorizedException({
            code: 'INVALID_SESSION_TOKEN',
            message: 'Unrecognized session token. Please sign in again.',
          });
        }
        const secret =
          this.config.get<string>('AUTH_SESSION_SECRET') ||
          this.config.get<string>('WEBHOOK_SECRET_KEY') ||
          'ckmos-dev-only-session-secret-change-me';
        const verified = verifyPortalSessionToken(devToken, secret);
        if (!verified.ok) {
          throw new UnauthorizedException({
            code: 'INVALID_SESSION_TOKEN',
            message: verified.reason,
          });
        }
        const actor: AuthActor = {
          userId: verified.claims.sub,
          oidcSubject: `portal:${verified.claims.portal}`,
          email: verified.claims.email,
          displayName: verified.claims.displayName,
          tenantId: verified.claims.tenantId,
          roles: verified.claims.roles,
          scopes: verified.claims.scopes,
          studentId: verified.claims.studentId,
          staffId: verified.claims.staffId,
        };
        if (required.length > 0 && !hasAllPermissions(actor, required)) {
          throw new ForbiddenException({
            code: 'INSUFFICIENT_PERMISSIONS',
            message: 'Your role does not have permission to access this resource.',
          });
        }
        req.actor = actor;
        return true;
      }

      const tenantSlug =
        typeof req.query?.tenant === 'string' ? req.query.tenant : undefined;
      let tenantId = 'dev-tenant';
      if (this.prisma.isConnected) {
        try {
          const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
          tenantId = tenant.id;
        } catch {
          // Keep placeholder id so routes handle DATABASE_UNAVAILABLE / TENANT_NOT_FOUND cleanly
        }
      }
      req.actor = {
        userId: 'dev-admin',
        oidcSubject: 'dev-bypass',
        email: 'dev-admin@ckmos.local',
        displayName: 'Dev Super Admin',
        tenantId,
        roles: ['SUPER_ADMIN'],
        scopes: [{ scopeType: 'TENANT', scopeId: tenantId }],
      };
      return true;
    }

    const authHeader = req.header('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      throw new UnauthorizedException({
        code: 'MISSING_BEARER_TOKEN',
        message: 'Authentication required. Provide a valid Bearer access token.',
      });
    }

    const issuer = this.config.get<string>('OIDC_ISSUER_URL', '');
    const audience = this.config.get<string>('OIDC_AUDIENCE', 'ckmos-api');
    if (!issuer) {
      throw new UnauthorizedException({
        code: 'OIDC_NOT_CONFIGURED',
        message: 'OIDC_ISSUER_URL is not configured.',
      });
    }

    const jwks = await this.fetchJwks(issuer);
    const verified = verifyRs256JwtWithJwks(token, jwks, { issuer, audience });
    if (!verified.ok) {
      throw new UnauthorizedException({
        code: 'INVALID_ACCESS_TOKEN',
        message: verified.reason,
      });
    }

    const tenant = await this.tenants.resolveActiveTenant();
    const user = await this.prisma.user.findUnique({
      where: { oidcSubject: verified.claims.sub },
      include: {
        memberships: {
          where: { tenantId: tenant.id, isActive: true },
          include: {
            userRoles: { include: { role: true } },
            scopeGrants: true,
          },
        },
      },
    });

    const membership = user?.memberships[0];
    if (!user || !user.isActive || !membership) {
      throw new ForbiddenException({
        code: 'TENANT_MEMBERSHIP_REQUIRED',
        message: 'Your account does not have active access to this institution.',
      });
    }

    const actor: AuthActor = {
      userId: user.id,
      oidcSubject: user.oidcSubject,
      email: user.email,
      displayName: user.displayName,
      tenantId: tenant.id,
      roles: membership.userRoles.map((ur) => ur.role.code as RoleTemplate),
      scopes: membership.scopeGrants.map((g) => ({
        scopeType: g.scopeType as ScopeType,
        scopeId: g.scopeId,
      })),
    };

    if (required.length > 0 && !hasAllPermissions(actor, required)) {
      throw new ForbiddenException({
        code: 'INSUFFICIENT_PERMISSIONS',
        message: 'You do not have permission to perform this action.',
      });
    }

    req.actor = actor;
    return true;
  }
}
