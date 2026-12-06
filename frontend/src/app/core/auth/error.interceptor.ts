import {
  HttpInterceptorFn,
  HttpErrorResponse,
} from '@angular/common/http';
import { throwError, catchError } from 'rxjs';
import { ApiError } from '../models/auth.models';

function friendlyMessage(status: number, body: Partial<ApiError>): string {
  if (status === 429) return body?.message || 'Too many attempts — please wait a moment before trying again.';
  if (status === 503) return 'Service temporarily unavailable — please try again shortly.';
  // Use backend message if safe (no stack traces / SQL keywords)
  const msg = body?.message ?? '';
  if (msg && !/(Exception|at com\.|at java\.|SQL|ORA-|psql|smtp\.gmail|password)/i.test(msg)) return msg;
  return 'An unexpected error occurred. Please try again.';
}

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  return next(req).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse)) return throwError(() => err);

      let body: Partial<ApiError> = {};
      try {
        body = typeof err.error === 'string' ? JSON.parse(err.error) : (err.error as Partial<ApiError>) ?? {};
      } catch {
        body = {};
      }

      const apiError: ApiError = {
        code: body.code ?? `HTTP_${err.status}`,
        status: err.status,
        message: friendlyMessage(err.status, body),
        correlationId: body.correlationId ?? '',
        fieldErrors: body.fieldErrors ?? [],
      };

      return throwError(() => apiError);
    })
  );
};
