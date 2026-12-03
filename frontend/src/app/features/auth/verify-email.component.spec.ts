import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { VerifyEmailComponent } from './verify-email.component';
import { AuthService, NotificationService } from '../../core';
import { OnboardingStateService } from '../../core/services/onboarding-state.service';

describe('VerifyEmailComponent', () => {
  let fixture: ComponentFixture<VerifyEmailComponent>;
  let component: VerifyEmailComponent;
  let mockAuth: { verifyEmail: ReturnType<typeof vi.fn>; resendOtp: ReturnType<typeof vi.fn> };
  let onboardingState: OnboardingStateService;

  beforeEach(async () => {
    mockAuth = {
      verifyEmail: vi.fn(),
      resendOtp: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [VerifyEmailComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: mockAuth },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn(), info: vi.fn() } },
      ],
    }).compileComponents();

    onboardingState = TestBed.inject(OnboardingStateService);
    onboardingState.setPendingVerification('new@example.com', '654321');
    fixture = TestBed.createComponent(VerifyEmailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('displays devOtp banner only when API provides devOtp and fills code on click', () => {
    expect(component.devOtp()).toBe('654321');
    expect(fixture.nativeElement.textContent).toContain('654321');
    component.fillDevOtp();
    expect(component.form.controls.otp.value).toBe('654321');
  });

  it('verifies OTP and transitions to verified state', () => {
    mockAuth.verifyEmail.mockReturnValue(of({ status: 'ok', message: 'Verified' }));
    component.fillDevOtp();
    component.onVerify();
    expect(mockAuth.verifyEmail).toHaveBeenCalledWith({ email: 'new@example.com', otp: '654321' });
    expect(component.verified()).toBe(true);
  });

  it('shows backend attempt error message when OTP fails', () => {
    mockAuth.verifyEmail.mockReturnValue(
      throwError(() => ({ status: 422, message: 'Invalid OTP. 2 attempts remaining.' }))
    );
    component.form.controls.otp.setValue('111111');
    component.onVerify();
    expect(component.errorMessage()).toContain('2 attempts remaining');
  });

  it('resends OTP with countdown and updates devOtp', () => {
    component.cooldown.set(0);
    mockAuth.resendOtp.mockReturnValue(of({ status: 'ok', message: 'Sent', devOtp: '998877' }));
    component.onResend();
    expect(component.devOtp()).toBe('998877');
    expect(component.cooldown()).toBe(30);
  });
});
