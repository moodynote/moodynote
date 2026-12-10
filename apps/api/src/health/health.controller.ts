import { Controller, Get, Inject, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../common/decorators/auth.decorators';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { HealthService, type ReadinessReport } from './health.service';

@Public()
@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  // Touches no dependency, so a brief database outage does not get a healthy process restarted.
  @Get()
  @ApiOperation({ summary: 'Liveness probe' })
  live(): { status: 'ok'; version: string; uptimeSeconds: number } {
    return {
      status: 'ok',
      version: this.env.APP_VERSION,
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe, including dependency status' })
  async ready(@Res({ passthrough: true }) response: Response): Promise<ReadinessReport> {
    const report = await this.health.checkReadiness();
    response.status(report.status === 'ok' ? 200 : 503);
    return report;
  }
}
