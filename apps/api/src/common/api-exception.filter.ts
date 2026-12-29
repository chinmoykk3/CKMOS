import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { ApiErrorEnvelope } from '@ckmos/shared-types';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { requestId?: string }>();
    const requestId = req.requestId || 'unknown';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'An unexpected error occurred.';
    let fieldErrors: Record<string, string[]> | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
        code = HttpStatus[status] || 'HTTP_ERROR';
      } else if (body && typeof body === 'object') {
        const record = body as Record<string, unknown>;
        code = typeof record.code === 'string' ? record.code : HttpStatus[status] || 'HTTP_ERROR';
        if (Array.isArray(record.message)) {
          message = 'Validation failed. Check the highlighted fields.';
          fieldErrors = { request: record.message.map(String) };
          code = 'VALIDATION_ERROR';
        } else if (typeof record.message === 'string') {
          message = record.message;
        }
      }
    } else if (exception instanceof Error) {
      this.logger.error(`[${requestId}] ${exception.message}`, exception.stack);
    }

    const envelope: ApiErrorEnvelope = {
      code,
      message,
      ...(fieldErrors ? { fieldErrors } : {}),
      requestId,
    };

    res.status(status).json(envelope);
  }
}
