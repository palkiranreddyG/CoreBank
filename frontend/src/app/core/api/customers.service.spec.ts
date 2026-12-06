import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { CustomersService } from './customers.service';
import { CustomerProfile, UpdateCustomerProfileRequest } from './customer.models';

describe('CustomersService', () => {
  let service: CustomersService;
  let httpTesting: HttpTestingController;

  const mockProfile: CustomerProfile = {
    id: 1,
    userId: 10,
    fullName: 'Jane Doe',
    phone: '+919876543210',
    dateOfBirth: '1990-05-15',
    address: '123 Marine Drive, Mumbai',
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        CustomersService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(CustomersService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  it('starts with null profile and false loading', () => {
    expect(service.profile()).toBeNull();
    expect(service.loading()).toBe(false);
    expect(service.error()).toBeNull();
  });

  it('getProfile fetches customer profile and updates signals', () => {
    let result: CustomerProfile | undefined;
    service.getProfile().subscribe(data => {
      result = data;
    });

    expect(service.loading()).toBe(true);

    const req = httpTesting.expectOne('/api/v1/customers/me');
    expect(req.request.method).toBe('GET');
    req.flush(mockProfile);

    expect(result).toEqual(mockProfile);
    expect(service.profile()).toEqual(mockProfile);
    expect(service.loading()).toBe(false);
    expect(service.error()).toBeNull();
  });

  it('updateProfile sends PUT and updates profile signal', () => {
    const updateReq: UpdateCustomerProfileRequest = {
      fullName: 'Jane Smith',
      phone: '+919876543211',
      address: '456 MG Road, Bangalore',
    };
    const updatedProfile: CustomerProfile = {
      ...mockProfile,
      ...updateReq,
    };

    let result: CustomerProfile | undefined;
    service.updateProfile(updateReq).subscribe(data => {
      result = data;
    });

    const req = httpTesting.expectOne('/api/v1/customers/me');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(updateReq);
    req.flush(updatedProfile);

    expect(result).toEqual(updatedProfile);
    expect(service.profile()).toEqual(updatedProfile);
  });

  it('handles error when getProfile fails', () => {
    service.getProfile().subscribe({
      next: () => {},
      error: () => {},
    });

    const req = httpTesting.expectOne('/api/v1/customers/me');
    req.flush({ message: 'Profile not found' }, { status: 404, statusText: 'Not Found' });

    expect(service.loading()).toBe(false);
    expect(service.error()).toBe('Profile not found');
  });

  it('acknowledgeOnboarding posts to /me/onboarding/acknowledge and updates profile signal', () => {
    const acked: CustomerProfile = {
      ...mockProfile,
      status: 'KYC_APPROVED',
      onboardingAcknowledged: true,
      onboardingAckAt: '2026-12-06T14:00:00Z',
    };

    let result: CustomerProfile | undefined;
    service.acknowledgeOnboarding().subscribe(res => {
      result = res;
    });

    const req = httpTesting.expectOne('/api/v1/customers/me/onboarding/acknowledge');
    expect(req.request.method).toBe('POST');
    req.flush(acked);

    expect(result).toEqual(acked);
    expect(service.profile()).toEqual(acked);
  });
});
