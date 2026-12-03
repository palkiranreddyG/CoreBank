import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { KycService } from './kyc.service';

describe('KycService', () => {
  let service: KycService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [KycService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(KycService);
    http = TestBed.inject(HttpTestingController);
  });

  it('getStatus fetches GET /api/v1/kyc/status', () => {
    let res: unknown;
    service.getStatus().subscribe(r => (res = r));
    const req = http.expectOne('/api/v1/kyc/status');
    expect(req.request.method).toBe('GET');
    req.flush({ customerStatus: 'KYC_PENDING', simulated: true });
    expect(res).toEqual({ customerStatus: 'KYC_PENDING', simulated: true });
  });

  it('submitKyc sends JSON when no file is provided', () => {
    service.submitKyc('PAN', 'ABCDE1234F').subscribe();
    const req = http.expectOne('/api/v1/kyc/submissions');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ documentType: 'PAN', documentNumber: 'ABCDE1234F' });
    req.flush({ id: 1, status: 'PENDING' });
  });

  it('submitKyc sends FormData with query params when file is provided', () => {
    const file = new File(['abc'], 'id.png', { type: 'image/png' });
    service.submitKyc('PAN', 'ABCDE1234F', file).subscribe();
    const req = http.expectOne(
      r => r.url === '/api/v1/kyc/submissions' && r.params.get('documentType') === 'PAN'
    );
    expect(req.request.method).toBe('POST');
    expect(req.request.body instanceof FormData).toBe(true);
    req.flush({ id: 2, status: 'PENDING', hasDocument: true });
  });
});
