import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { CurrentActor } from './auth.decorators';
import type { AuthActor } from './rbac.policy';

@ApiTags('identity')
@ApiBearerAuth()
@Controller('identity')
export class IdentityController {
  constructor(private readonly config: ConfigService) {}

  @Get('me')
  getMe(@CurrentActor() actor: AuthActor) {
    const isProd = process.env.NODE_ENV === 'production';
    const authMode = this.config.get<string>('AUTH_MODE', isProd ? 'oidc' : 'dev-bypass');
    return {
      user: {
        id: actor.userId,
        email: actor.email,
        displayName: actor.displayName,
        studentId: actor.studentId,
      },
      tenantId: actor.tenantId,
      roles: actor.roles,
      scopes: actor.scopes,
      authMode: isProd ? 'oidc' : authMode,
    };
  }
}
