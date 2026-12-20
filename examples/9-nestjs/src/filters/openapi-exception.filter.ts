import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { error } from 'express-openapi-validator';

type ValidationError = InstanceType<(typeof error)[keyof typeof error]>;

@Catch(...Object.values(error))
export class OpenApiExceptionFilter implements ExceptionFilter {
  catch(exception: ValidationError, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const { status, name, path, errors, headers } = exception;
    if (headers) response.set(headers);
    response.status(status).json({ name, status, path, errors });
  }
}
