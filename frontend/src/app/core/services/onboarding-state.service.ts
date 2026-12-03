import { Injectable, signal } from '@angular/core';

/**
 * In-memory handoff state between registration and simulated email OTP verification.
 * Never persisted to web storage.
 */
@Injectable({ providedIn: 'root' })
export class OnboardingStateService {
  readonly pendingEmail = signal<string | null>(null);
  readonly devOtp = signal<string | null>(null);

  setPendingVerification(email: string, devOtp?: string | null): void {
    this.pendingEmail.set(email);
    this.devOtp.set(devOtp ?? null);
  }

  clear(): void {
    this.pendingEmail.set(null);
    this.devOtp.set(null);
  }
}
