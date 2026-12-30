import { Controller, Get, Header } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { globalMetricsRegistry } from '../../common/metrics';
import { RequirePermissions } from '../auth/auth.decorators';

@ApiTags('observability')
@ApiBearerAuth()
@RequirePermissions('audit:read')
@Controller('metrics')
export class MetricsController {
  @Get()
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  prometheus(): string {
    return globalMetricsRegistry.toPrometheusText();
  }

  @Get('json')
  json() {
    return globalMetricsRegistry.getJsonSnapshot();
  }
}
