import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { HealthResponse } from '@ckmos/shared-types';
import { PrismaService } from '../../prisma/prisma.service';
import { Public } from '../auth/auth.decorators';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async getHealth(): Promise<HealthResponse> {
    let dbConnected = false;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      dbConnected = true;
      this.prisma.isConnected = true;
    } catch {
      dbConnected = false;
      this.prisma.isConnected = false;
    }

    return {
      status: dbConnected ? 'ok' : 'degraded',
      service: 'ckmos-api',
      database: dbConnected ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString(),
    };
  }
}
