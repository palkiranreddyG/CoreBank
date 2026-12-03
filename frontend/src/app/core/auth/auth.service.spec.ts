import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthService } from './auth.service';
import { AuthResponse } from '../models/auth.models';

describe('AuthService', () => {
  let service: AuthService;
  let httpTesting: HttpTestingController;

  const mockUser = {
    id: 1,
    email: 'alice@demo.corebank.local',
    roles: ['CUSTOMER'],
  };

  const mockAdminUser = {
    id: 99,
    email: 'admin@corebank.local',
    roles: ['ADMIN'],
  };

  const mockAuthResponse: AuthResponse = {
    accessToken: 'test-access-token-abc',
    expiresIn: 900,
    user: mockUser,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        AuthService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(AuthService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  it('starts with null accessToken and currentUser (unauthenticated)', () => {
    expect(service.accessToken()).toBeNull();
    expect(service.currentUser()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.isAdmin()).toBe(false);
  });

  it('login stores accessToken and user in memory signals', () => {
    service.login({ email: 'alice@demo.corebank.local', password: 'password' }).subscribe();

    const req = httpTesting.expectOne('/api/v1/auth/login');
    expect(req.request.method).toBe('POST');
    expect(req.request.withCredentials).toBe(true);
    req.flush(mockAuthResponse);

    expect(service.accessToken()).toBe('test-access-token-abc');
    expect(service.currentUser()).toEqual(mockUser);
    expect(service.isAuthenticated()).toBe(true);
    expect(service.isAdmin()).toBe(false);
  });

  it('correctly identifies admin users via isAdmin signal', () => {
    service.login({ email: 'admin@corebank.local', password: 'password' }).subscribe();

    const req = httpTesting.expectOne('/api/v1/auth/login');
    req.flush({ ...mockAuthResponse, user: mockAdminUser });

    expect(service.isAuthenticated()).toBe(true);
    expect(service.isAdmin()).toBe(true);
  });

  it('refresh restores session signals with withCredentials: true', () => {
    service.refresh().subscribe();

    const req = httpTesting.expectOne('/api/v1/auth/refresh');
    expect(req.request.method).toBe('POST');
    expect(req.request.withCredentials).toBe(true);
    req.flush(mockAuthResponse);

    expect(service.accessToken()).toBe('test-access-token-abc');
    expect(service.isAuthenticated()).toBe(true);
  });

  it('logout calls POST /api/v1/auth/logout and clears in-memory state', () => {
    // Populate session first
    service.login({ email: 'alice@demo.corebank.local', password: 'password' }).subscribe();
    httpTesting.expectOne('/api/v1/auth/login').flush(mockAuthResponse);
    expect(service.isAuthenticated()).toBe(true);

    // Call logout
    service.logout().subscribe();
    const req = httpTesting.expectOne('/api/v1/auth/logout');
    expect(req.request.method).toBe('POST');
    req.flush({ message: 'Logged out successfully' });

    expect(service.accessToken()).toBeNull();
    expect(service.currentUser()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
  });

  it('clearSession immediately wipes in-memory tokens', () => {
    service.login({ email: 'alice@demo.corebank.local', password: 'password' }).subscribe();
    httpTesting.expectOne('/api/v1/auth/login').flush(mockAuthResponse);

    service.clearSession();
    expect(service.accessToken()).toBeNull();
    expect(service.currentUser()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
  });

  it('never writes access or refresh tokens to localStorage or sessionStorage', () => {
    localStorage.clear();
    sessionStorage.clear();

    service.login({ email: 'alice@demo.corebank.local', password: 'password' }).subscribe();
    httpTesting.expectOne('/api/v1/auth/login').flush(mockAuthResponse);

    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});
