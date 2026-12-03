import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { SecurityService } from './security.service';

describe('SecurityService', () => {
  let service: SecurityService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [SecurityService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(SecurityService);
    http = TestBed.inject(HttpTestingController);
  });

  it('calls MPIN status, set, change, and password change endpoints', () => {
    service.getMpinStatus().subscribe();
    expect(http.expectOne('/api/v1/security/mpin/status').request.method).toBe('GET');

    service.setMpin('482916').subscribe();
    const setReq = http.expectOne('/api/v1/security/mpin');
    expect(setReq.request.method).toBe('POST');
    setReq.flush({ status: 'ok' });

    service.changeMpin({ currentMpin: '482916', password: 'Password123', newMpin: '739284' }).subscribe();
    const chReq = http.expectOne('/api/v1/security/mpin');
    expect(chReq.request.method).toBe('PUT');
    chReq.flush({ status: 'ok' });

    service.changePassword({ currentPassword: 'Password123', newPassword: 'NewPassword456' }).subscribe();
    const pwdReq = http.expectOne('/api/v1/security/change-password');
    expect(pwdReq.request.method).toBe('POST');
    pwdReq.flush({ status: 'ok' });
  });
});
