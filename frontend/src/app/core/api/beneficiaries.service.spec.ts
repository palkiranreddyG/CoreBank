import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { BeneficiariesService } from './beneficiaries.service';

describe('BeneficiariesService', () => {
  let service: BeneficiariesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [BeneficiariesService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(BeneficiariesService);
    http = TestBed.inject(HttpTestingController);
  });

  it('lists, adds, prepares transfer, and deletes beneficiaries', () => {
    service.list().subscribe();
    expect(http.expectOne('/api/v1/beneficiaries').request.method).toBe('GET');

    service.add({ verificationToken: 'tok', nickname: 'Rent' }).subscribe();
    const addReq = http.expectOne('/api/v1/beneficiaries');
    expect(addReq.request.method).toBe('POST');
    expect(addReq.request.body).toEqual({ verificationToken: 'tok', nickname: 'Rent' });
    addReq.flush({ id: 10 });

    service.prepareTransfer(10).subscribe();
    expect(http.expectOne('/api/v1/beneficiaries/10/prepare-transfer').request.method).toBe('POST');

    service.remove(10).subscribe();
    expect(http.expectOne('/api/v1/beneficiaries/10').request.method).toBe('DELETE');
  });
});
