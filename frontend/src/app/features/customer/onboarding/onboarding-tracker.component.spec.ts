import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { provideRouter, Router } from '@angular/router';
import { OnboardingTrackerComponent } from './onboarding-tracker.component';
import { CustomersService, KycService, NotificationService } from '../../../core';

describe('OnboardingTrackerComponent', () => {
  let fixture: ComponentFixture<OnboardingTrackerComponent>;
  let component: OnboardingTrackerComponent;
  let mockCustomers: {
    completeProfile: ReturnType<typeof vi.fn>;
    acknowledgeOnboarding: ReturnType<typeof vi.fn>;
  };
  let mockKyc: { getStatus: ReturnType<typeof vi.fn>; submitKyc: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    mockCustomers = {
      completeProfile: vi.fn().mockReturnValue(of({ status: 'PROFILE_COMPLETE' })),
      acknowledgeOnboarding: vi.fn().mockReturnValue(of({ status: 'KYC_APPROVED', onboardingAcknowledged: true })),
    };
    mockKyc = {
      getStatus: vi.fn().mockReturnValue(of({ customerStatus: 'EMAIL_VERIFIED', simulated: true })),
      submitKyc: vi.fn().mockReturnValue(of({ id: 1, status: 'PENDING' })),
    };

    await TestBed.configureTestingModule({
      imports: [OnboardingTrackerComponent],
      providers: [
        provideRouter([]),
        { provide: CustomersService, useValue: mockCustomers },
        { provide: KycService, useValue: mockKyc },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn(), info: vi.fn() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OnboardingTrackerComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('shows centered KYC required modal initially and opens Indian KYC form on Continue to KYC', () => {
    expect(fixture.nativeElement.textContent).toContain('Complete Your KYC to Activate Banking');
    expect(fixture.nativeElement.textContent).toContain('Continue to KYC');
    component.continueToKycForm();
    fixture.detectChanges();
    expect(component.showKycForm()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Tax Identification (PAN or Form 60)');
  });

  it('enforces PAN or Form 60 and allows Aadhaar without requiring Driving Licence', () => {
    component.continueToKycForm();
    fixture.detectChanges();

    component.kycForm.patchValue({
      fatherOrSpouseName: 'Rajesh Mehta',
      nationality: 'Indian',
      occupation: 'Salaried',
      incomeBand: '10L_25L',
      addressLine: '12 MG Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560001',
      hasPan: true,
      panNumber: 'ABCDE1234F',
      ovdType: 'AADHAAR',
      ovdNumber: '999988887777',
    });

    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'aadhaar.png', { type: 'image/png' });
    component.onFileSelected({ target: { files: [png] } } as unknown as Event);
    expect(component.kycForm.valid).toBe(true);

    component.submitKyc();
    expect(mockCustomers.completeProfile).toHaveBeenCalled();
    expect(mockKyc.submitKyc).toHaveBeenCalledWith(
      'AADHAAR',
      '999988887777',
      png,
      expect.objectContaining({ hasPan: true, panNumber: 'ABCDE1234F', requireDocument: true })
    );
  });

  it('supports Form 60 declaration when PAN is unavailable', () => {
    component.continueToKycForm();
    component.kycForm.patchValue({
      fatherOrSpouseName: 'Rajesh Mehta',
      nationality: 'Indian',
      occupation: 'Student',
      incomeBand: 'UNDER_5L',
      addressLine: '12 MG Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560001',
      hasPan: false,
      form60Declared: false,
      ovdType: 'PASSPORT',
      ovdNumber: 'A1234567',
    });
    expect(component.kycForm.valid).toBe(false);

    component.kycForm.controls.form60Declared.setValue(true);
    expect(component.kycForm.valid).toBe(true);
  });

  it('rejects oversized KYC files (> 1 MB) client-side', () => {
    const big = new File([new Uint8Array(1_048_577)], 'huge.png', { type: 'image/png' });
    component.onFileSelected({ target: { files: [big] } } as unknown as Event);
    expect(component.fileError()).toContain('1 MB');
    expect(component.selectedFile()).toBeNull();
  });

  it('shows rejection reason with Resubmit KYC option and awaiting-review confirmation', () => {
    mockKyc.getStatus.mockReturnValue(
      of({
        customerStatus: 'KYC_REJECTED',
        simulated: true,
        latestSubmission: { rejectionReason: 'Blurry ID copy' },
      })
    );
    component.refreshStatus(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Blurry ID copy');
    expect(fixture.nativeElement.textContent).toContain('Resubmit KYC');

    component.startResubmission();
    fixture.detectChanges();
    expect(component.showKycForm()).toBe(true);

    mockKyc.getStatus.mockReturnValue(of({ customerStatus: 'KYC_PENDING', simulated: true }));
    component.refreshStatus(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Your KYC Is Awaiting Review');
  });

  it('shows centered post-approval success modal and acknowledges onboarding', () => {
    fixture.componentRef.setInput('profile', {
      id: 1,
      userId: 10,
      fullName: 'Aarav Mehta',
      phone: '9876543210',
      status: 'KYC_APPROVED',
      onboardingAcknowledged: false,
    });
    fixture.componentRef.setInput('accounts', [
      { id: 5, accountNumber: '100000000019', type: 'SAVINGS', status: 'ACTIVE', currency: 'INR', balance: 0, createdAt: '2026-12-05T00:00:00Z' },
    ]);
    mockKyc.getStatus.mockReturnValue(of({ customerStatus: 'KYC_APPROVED', simulated: true }));
    component.refreshStatus(false);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('KYC Approved! Welcome to CoreBank');
    expect(fixture.nativeElement.textContent).toContain('Continue to Dashboard');

    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    component.acknowledgeAndContinue();
    expect(mockCustomers.acknowledgeOnboarding).toHaveBeenCalled();
    expect(navSpy).toHaveBeenCalledWith('/app/dashboard');

    fixture.componentRef.setInput('profile', {
      id: 1,
      userId: 10,
      fullName: 'Aarav Mehta',
      phone: '9876543210',
      status: 'KYC_APPROVED',
      onboardingAcknowledged: true,
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('KYC Approved! Welcome to CoreBank');
  });
});
