import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthService } from '../auth/auth.service';
import { authGuard } from './auth.guard';
import { guestGuard } from './guest.guard';
import { roleGuard } from './role.guard';
import { customerGuard } from './customer.guard';

describe('Auth Route Guards', () => {
  let auth: AuthService;
  let router: Router;

  const mockRoute = {} as ActivatedRouteSnapshot;
  const mockState = { url: '/app/dashboard' } as RouterStateSnapshot;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        AuthService,
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: Router,
          useValue: {
            createUrlTree: (commands: string[], extras?: unknown) => ({
              commands,
              extras,
              toString: () => commands.join('/'),
            }),
          },
        },
      ],
    });

    auth = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
  });

  describe('authGuard', () => {
    it('redirects to /login?returnUrl when unauthenticated', () => {
      const result = TestBed.runInInjectionContext(() =>
        authGuard(mockRoute, mockState)
      ) as UrlTree;

      expect(result).toBeDefined();
      expect((result as any).commands).toEqual(['/login']);
      expect((result as any).extras?.queryParams?.returnUrl).toBe('/app/dashboard');
    });

    it('allows navigation when user is authenticated', () => {
      // @ts-expect-error accessing private signal for test
      auth._accessToken.set('valid-token');

      const result = TestBed.runInInjectionContext(() =>
        authGuard(mockRoute, mockState)
      );
      expect(result).toBe(true);
    });
  });

  describe('guestGuard', () => {
    it('allows unauthenticated users to access guest routes', () => {
      const result = TestBed.runInInjectionContext(() =>
        guestGuard(mockRoute, mockState)
      );
      expect(result).toBe(true);
    });

    it('redirects authenticated regular user to /app/dashboard', () => {
      // @ts-expect-error accessing private signal
      auth._accessToken.set('valid-token');
      // @ts-expect-error accessing private signal
      auth._currentUser.set({ id: 1, email: 'alice@corebank.local', roles: ['CUSTOMER'] });

      const result = TestBed.runInInjectionContext(() =>
        guestGuard(mockRoute, mockState)
      ) as UrlTree;

      expect((result as any).commands).toEqual(['/app/dashboard']);
    });

    it('redirects authenticated admin user to /admin/dashboard', () => {
      // @ts-expect-error accessing private signal
      auth._accessToken.set('admin-token');
      // @ts-expect-error accessing private signal
      auth._currentUser.set({ id: 99, email: 'admin@corebank.local', roles: ['ADMIN'] });

      const result = TestBed.runInInjectionContext(() =>
        guestGuard(mockRoute, mockState)
      ) as UrlTree;

      expect((result as any).commands).toEqual(['/admin/dashboard']);
    });
  });

  describe('roleGuard', () => {
    it('blocks user without required role and redirects to /forbidden', () => {
      // @ts-expect-error accessing private signal
      auth._accessToken.set('token');
      // @ts-expect-error accessing private signal
      auth._currentUser.set({ id: 1, email: 'alice@corebank.local', roles: ['CUSTOMER'] });

      const guard = roleGuard('ADMIN');
      const result = TestBed.runInInjectionContext(() =>
        guard(mockRoute, mockState)
      ) as UrlTree;

      expect((result as any).commands).toEqual(['/forbidden']);
    });

    it('allows user with required role', () => {
      // @ts-expect-error accessing private signal
      auth._accessToken.set('token');
      // @ts-expect-error accessing private signal
      auth._currentUser.set({ id: 99, email: 'admin@corebank.local', roles: ['ADMIN'] });

      const guard = roleGuard('ADMIN');
      const result = TestBed.runInInjectionContext(() =>
        guard(mockRoute, mockState)
      );
      expect(result).toBe(true);
    });
  });

  describe('customerGuard', () => {
    it('redirects admin to /admin/dashboard when accessing /app', () => {
      // @ts-expect-error accessing private signal
      auth._accessToken.set('token');
      // @ts-expect-error accessing private signal
      auth._currentUser.set({ id: 99, email: 'admin@corebank.local', roles: ['ADMIN'] });

      const result = TestBed.runInInjectionContext(() =>
        customerGuard(mockRoute, mockState)
      ) as UrlTree;

      expect((result as any).commands).toEqual(['/admin/dashboard']);
    });

    it('allows customer to access /app', () => {
      // @ts-expect-error accessing private signal
      auth._accessToken.set('token');
      // @ts-expect-error accessing private signal
      auth._currentUser.set({ id: 1, email: 'alice@corebank.local', roles: ['CUSTOMER'] });

      const result = TestBed.runInInjectionContext(() =>
        customerGuard(mockRoute, mockState)
      );
      expect(result).toBe(true);
    });

    it('blocks teller from accessing /app customer portal routes', () => {
      // @ts-expect-error accessing private signal
      auth._accessToken.set('token');
      // @ts-expect-error accessing private signal
      auth._currentUser.set({ id: 2, email: 'teller@corebank.local', roles: ['TELLER'] });

      const result = TestBed.runInInjectionContext(() =>
        customerGuard(mockRoute, mockState)
      ) as UrlTree;
      expect((result as any).commands).toEqual(['/forbidden']);
    });
  });
});
