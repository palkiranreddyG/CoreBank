import {
  HttpInterceptorFn,
  HttpRequest,
  HttpHandlerFn,
  HttpErrorResponse,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import {
  BehaviorSubject,
  Observable,
  throwError,
  filter,
  take,
  switchMap,
  catchError,
} from 'rxjs';
import { AuthService } from './auth.service';

// Singleton refresh state shared across all calls within one app instance
let isRefreshing = false;
const refreshDone$ = new BehaviorSubject<string | null>(null);

/** Routes that must NOT receive a Bearer header */
const AUTH_PATHS = [
  '/api/v1/auth/login',
  '/api/v1/auth/register',
  '/api/v1/auth/verify-email',
  '/api/v1/auth/resend-otp',
  '/api/v1/auth/refresh',
  '/api/v1/auth/logout',
];

function isAuthPath(url: string): boolean {
  return AUTH_PATHS.some(p => url.includes(p));
}

function addBearer(req: HttpRequest<unknown>, token: string): HttpRequest<unknown> {
  return req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
}

export const tokenInterceptor: HttpInterceptorFn = (
  req: HttpRequest<unknown>,
  next: HttpHandlerFn
): Observable<import('@angular/common/http').HttpEvent<unknown>> => {
  const auth = inject(AuthService);
  const router = inject(Router);

  // 1. Attach Bearer if we have a token and this is not an auth endpoint
  const token = auth.accessToken();
  const shouldAttach = token && req.url.startsWith('/api') && !isAuthPath(req.url);
  const outReq = shouldAttach ? addBearer(req, token) : req;

  return next(outReq).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse) || err.status !== 401 || isAuthPath(req.url)) {
        return throwError(() => err);
      }

      // 2. Single-flight refresh: queue concurrent 401s
      if (isRefreshing) {
        return refreshDone$.pipe(
          filter((t): t is string => t !== null),
          take(1),
          switchMap(newToken => next(addBearer(req, newToken)))
        );
      }

      isRefreshing = true;
      refreshDone$.next(null);

      return auth.refresh().pipe(
        switchMap(res => {
          isRefreshing = false;
          refreshDone$.next(res.accessToken);
          return next(addBearer(req, res.accessToken));
        }),
        catchError(refreshErr => {
          isRefreshing = false;
          refreshDone$.next(null);
          auth.clearSession();
          const returnUrl = req.url;
          router.navigate(['/login'], { queryParams: { returnUrl } });
          return throwError(() => refreshErr);
        })
      );
    })
  );
};
