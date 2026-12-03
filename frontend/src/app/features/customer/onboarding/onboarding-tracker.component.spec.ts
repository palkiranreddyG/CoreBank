import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { OnboardingTrackerComponent } from './onboarding-tracker.component';
import { CustomersService, KycService, SecurityService, NotificationService } from '../../../core';

describe('OnboardingTrackerComponent', () => {
  let fixture: ComponentFixture<OnboardingTrackerComponent>;
  let component: OnboardingTrackerComponent;
  let mockCustomers: { completeProfile: ReturnType<typeof vi.fn> };
  let mockKyc: { getStatus: ReturnType<typeof vi.fn>; submitKyc: ReturnType<typeof vi.fn> };
  let mockSecurity: { setMpin: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    mockCustomers = { completeProfile: vi.fn().mockReturnValue(of({ status: 'PROFILE_COMPLETE' })) };
    mockKyc = {
      getStatus: vi.fn().mockReturnValue(of({ customerStatus: 'EMAIL_VERIFIED', simulated: true })),
      submitKyc: vi.fn().mockReturnValue(of({ id: 1, status: 'PENDING' })),
    };
    mockSecurity = { setMpin: vi.fn().mockReturnValue(of({ status: 'ok' })) };

    await TestBed.configureTestingModule({
      imports: [OnboardingTrackerComponent],
      providers: [
        { provide: CustomersService, useValue: mockCustomers },
        { provide: KycService, useValue: mockKyc },
        { provide: SecurityService, useValue: mockSecurity },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn(), info: vi.fn() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OnboardingTrackerComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('tracks progression from EMAIL_VERIFIED -> PROFILE_COMPLETE -> KYC_REJECTED', () => {
    expect(component.activeStepIndex()).toBe(1);

    mockKyc.getStatus.mockReturnValue(of({ customerStatus: 'PROFILE_COMPLETE', simulated: true }));
    component.refreshStatus(false);
    fixture.detectChanges();
    expect(component.activeStepIndex()).toBe(2);

    mockKyc.getStatus.mockReturnValue(
      of({
        customerStatus: 'KYC_REJECTED',
        simulated: true,
        latestSubmission: { rejectionReason: 'Blurry ID' },
      })
    );
    component.refreshStatus(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Blurry ID');
  });

  it('rejects oversized KYC files (> 1 MB) client-side', () => {
    const big = new File([new Uint8Array(1_048_577)], 'huge.png', { type: 'image/png' });
    component.onFileSelected({ target: { files: [big] } } as unknown as Event);
    expect(component.fileError()).toContain('1 MB');
    expect(component.selectedFile()).toBeNull();
  });

  it('shows MPIN setup when KYC_APPROVED and mpinSet is false', () => {
    mockKyc.getStatus.mockReturnValue(of({ customerStatus: 'KYC_APPROVED', simulated: true }));
    component.refreshStatus(false);
    fixture.componentRef.setInput('mpinSet', false);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Set Your Transaction MPIN');
    component.mpinForm.setValue({ mpin: '482916', confirmMpin: '482916' });
    component.submitMpin();
    expect(mockSecurity.setMpin).toHaveBeenCalledWith('482916');
  });
});
