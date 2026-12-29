import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class TenantService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Resolves the active tenant from deployment config in development.
   * Production must resolve tenant from verified domain mapping or validated OIDC identity claims.
   */
  async resolveActiveTenant(requestedSlug?: string) {
    if (!this.prisma.isConnected) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database is not connected. Start PostgreSQL with "pnpm infra:up" and run migrations.',
      });
    }
    const defaultSlug = this.config.get<string>('DEFAULT_TENANT_SLUG', 'ckmos-demo');
    const slug =
      process.env.NODE_ENV === 'production'
        ? defaultSlug
        : requestedSlug?.trim() || defaultSlug;

    const tenant = await this.prisma.tenant.findUnique({
      where: { slug },
      include: { settings: true },
    });

    if (!tenant || !tenant.isActive) {
      throw new NotFoundException({
        code: 'TENANT_NOT_FOUND',
        message: `Tenant "${slug}" was not found or is inactive. Run "pnpm db:seed" for demo data.`,
      });
    }
    return tenant;
  }
}
