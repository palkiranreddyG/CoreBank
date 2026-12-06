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
    onboardingState.setPendingVerification('new@gmail.com');
    fixture = TestBed.createComponent(VerifyEmailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('does not render any development OTP banner or Use code button', () => {
    const text = fixture.nativeElement.textContent as string;
    expect(text).not.toContain('Simulated Dev OTP');
    expect(text).not.toContain('Use code');
    expect(component.form.controls.email.value).toBe('new@gmail.com');
  });

  it('verifies manually entered OTP and transitions to verified state', () => {
    mockAuth.verifyEmail.mockReturnValue(of({ status: 'ok', message: 'Verified' }));
    component.form.controls.otp.setValue('654321');
    component.onVerify();
    expect(mockAuth.verifyEmail).toHaveBeenCalledWith({ email: 'new@gmail.com', otp: '654321' });
    expect(component.verified()).toBe(true);
  });

  it('shows backend attempt error message when OTP fails', () => {
    mockAuth.verifyEmail.mockReturnValue(
      throwError(() => ({ status: 422, message: 'Invalid or expired verification code.' }))
    );
    component.form.controls.otp.setValue('111111');
    component.onVerify();
    expect(component.errorMessage()).toContain('Invalid or expired verification code');
  });

  it('resends OTP with countdown and shows delivery error when resend fails', () => {
    component.cooldown.set(0);
    mockAuth.resendOtp.mockReturnValue(of({ status: 'ok', message: 'Sent' }));
    component.onResend();
    expect(component.cooldown()).toBe(30);
    expect(component.statusMessage()).toBe('Sent');

    component.cooldown.set(0);
    mockAuth.resendOtp.mockReturnValue(
      throwError(() => ({ status: 502, message: 'Unable to deliver email to the provided address.' }))
    );
    component.onResend();
    expect(component.errorMessage()).toContain('Unable to deliver email');
  });
});
