import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import {
  HttpClient,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { tokenInterceptor } from './token.interceptor';
import { AuthService } from './auth.service';

describe('tokenInterceptor', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let authService: AuthService;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        AuthService,
        provideHttpClient(withInterceptors([tokenInterceptor])),
        provideHttpClientTesting(),
        {
          provide: Router,
          useValue: { navigate: () => Promise.resolve(true) },
        },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
  });

  it('attaches Authorization Bearer to API requests when authenticated', () => {
    // Simulate active session
    // @ts-expect-error accessing private signal for test setup
    authService._accessToken.set('valid-token-123');

    http.get('/api/v1/accounts').subscribe();

    const req = httpTesting.expectOne('/api/v1/accounts');
    expect(req.request.headers.get('Authorization')).toBe('Bearer valid-token-123');
    req.flush([]);
  });

  it('does NOT attach Authorization Bearer to auth endpoints', () => {
    // @ts-expect-error accessing private signal for test setup
    authService._accessToken.set('valid-token-123');

    http.post('/api/v1/auth/login', {}).subscribe();
    const req = httpTesting.expectOne('/api/v1/auth/login');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  it('performs single-flight refresh on 401 and replays the original request', () => {
    // @ts-expect-error accessing private signal for test setup
    authService._accessToken.set('expired-token');

    let responseData: unknown = null;
    http.get('/api/v1/accounts').subscribe(data => {
      responseData = data;
    });

    // 1. Initial request fails with 401
    const req1 = httpTesting.expectOne('/api/v1/accounts');
    expect(req1.request.headers.get('Authorization')).toBe('Bearer expired-token');
    req1.flush({ message: 'Token expired' }, { status: 401, statusText: 'Unauthorized' });

    // 2. Interceptor triggers refresh call
    const refreshReq = httpTesting.expectOne('/api/v1/auth/refresh');
    expect(refreshReq.request.method).toBe('POST');
    refreshReq.flush({
      accessToken: 'new-refreshed-token',
      expiresIn: 900,
      user: { id: 1, email: 'alice@demo.corebank.local', roles: ['CUSTOMER'] },
    });

    // 3. Request is replayed with new token
    const replayedReq = httpTesting.expectOne('/api/v1/accounts');
    expect(replayedReq.request.headers.get('Authorization')).toBe('Bearer new-refreshed-token');
    replayedReq.flush([{ id: 'acc-1' }]);

    expect(responseData).toEqual([{ id: 'acc-1' }]);
  });
});
