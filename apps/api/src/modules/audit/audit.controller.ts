import { auditQuerySchema, type AuditPage } from '@moodynote/shared-types';
import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireGlobalRole } from '../../common/decorators/auth.decorators';
import { AuditService } from './audit.service';

@ApiTags('admin')
@Controller('admin/audit')
@RequireGlobalRole('owner')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Audit events, newest first, a page at a time' })
  page(@Query() query: Record<string, string>): Promise<AuditPage> {
    return this.audit.page(auditQuerySchema.parse(query));
  }
}
