import { Injectable, signal } from '@angular/core';

/**
 * In-memory handoff state between registration and email OTP verification.
 * Never persisted to web storage.
 */
@Injectable({ providedIn: 'root' })
export class OnboardingStateService {
  readonly pendingEmail = signal<string | null>(null);

  setPendingVerification(email: string): void {
    this.pendingEmail.set(email);
  }

  clear(): void {
    this.pendingEmail.set(null);
  }
}
