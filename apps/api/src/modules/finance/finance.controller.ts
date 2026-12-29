import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type {
  BulkInvoiceResultDto,
  FeeInvoiceDto,
  PaginatedResponse,
  VerifyPaymentResultDto,
} from '@ckmos/shared-types';
import { RequirePermissions } from '../auth/auth.decorators';
import {
  BulkGenerateInvoicesDto,
  ListInvoicesQueryDto,
  VerifyPaymentDto,
} from './dto/finance.dto';
import { FinanceService } from './finance.service';

@ApiTags('finance')
@ApiBearerAuth()
@Controller('finance')
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get('invoices')
  @RequirePermissions('finance:read')
  listInvoices(@Query() query: ListInvoicesQueryDto): Promise<PaginatedResponse<FeeInvoiceDto>> {
    return this.finance.listInvoices(query);
  }

  @Post('invoices/bulk-generate')
  @RequirePermissions('finance:invoice_generate')
  @ApiQuery({ name: 'tenant', required: false, description: 'Dev-only tenant slug override' })
  bulkGenerateInvoices(
    @Body() dto: BulkGenerateInvoicesDto,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ): Promise<BulkInvoiceResultDto> {
    return this.finance.bulkGenerateInvoices(dto, req.requestId, tenant);
  }

  @Post('payments/verify')
  @RequirePermissions('finance:payment_verify')
  @ApiQuery({ name: 'tenant', required: false, description: 'Dev-only tenant slug override' })
  verifyPayment(
    @Body() dto: VerifyPaymentDto,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ): Promise<VerifyPaymentResultDto> {
    return this.finance.verifyPayment(dto, req.requestId, tenant);
  }
}
