import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  OnInit,
  OnDestroy,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AuthService, ApiError, NotificationService } from '../../core';
import { OnboardingStateService } from '../../core/services/onboarding-state.service';

@Component({
  selector: 'app-verify-email',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, MatIconModule, MatProgressSpinnerModule],
  template: `
    <div class="auth-layout">
      <aside class="auth-layout__brand" aria-label="Email verification overview">
        <div class="brand-panel">
          <div class="brand-panel__header">
            <span class="brand-panel__mark" aria-hidden="true">C</span>
            <span class="brand-panel__name">CoreBank</span>
          </div>

          <div class="brand-panel__center">
            <p class="cb-eyebrow" style="margin-bottom: 10px;">Account Security</p>
            <h2 class="brand-panel__tagline">Verify your email to unlock KYC onboarding.</h2>
            <p class="brand-panel__body">
              We sent a 6-digit one-time passcode to your registered email address.
              Enter the code manually to activate your sign-in access.
            </p>
          </div>

          <div class="brand-panel__footer">
            Email OTP · Codes expire after 10 minutes with a limit of 5 verification attempts.
          </div>
        </div>
      </aside>

      <main class="auth-layout__main" id="main-content">
        <div class="verify-card cb-page-enter">
          <div class="verify-card__mobile-brand">
            <span class="brand-panel__mark" aria-hidden="true">C</span>
            <span class="brand-panel__name">CoreBank</span>
          </div>

          <header>
            <p class="cb-eyebrow">Email Verification</p>
            <h1 class="verify-card__title">Verify your email</h1>
            <p class="verify-card__subtitle">
              Enter the 6-digit verification code delivered to your email inbox.
            </p>
          </header>

          @if (verified()) {
            <div class="cb-banner cb-banner--success" role="status" aria-live="polite">
              <mat-icon aria-hidden="true">check_circle</mat-icon>
              <div>
                <strong>Email Verified</strong>
                <p>Sign in now to complete your Indian KYC verification and activate your account.</p>
              </div>
            </div>
            <a routerLink="/login" class="cb-btn cb-btn--primary" style="width:100%;">
              Continue to Sign In
            </a>
          } @else {
            @if (errorMessage()) {
              <div class="auth-error-banner" role="alert" aria-live="assertive">
                <mat-icon aria-hidden="true">error_outline</mat-icon>
                <span>{{ errorMessage() }}</span>
              </div>
            }

            @if (statusMessage()) {
              <div class="cb-banner cb-banner--info" role="status" aria-live="polite">
                <mat-icon aria-hidden="true">mark_email_read</mat-icon>
                <span>{{ statusMessage() }}</span>
              </div>
            }

            <form [formGroup]="form" (ngSubmit)="onVerify()" class="verify-form" novalidate>
              <div class="cb-field">
                <label class="cb-label" for="otp-email">Email Address <span class="required-indicator">*</span></label>
                <input
                  id="otp-email"
                  type="email"
                  class="cb-input"
                  [class.cb-input--invalid]="form.controls.email.touched && form.controls.email.invalid"
                  formControlName="email"
                  autocomplete="email"
                  placeholder="name@gmail.com" />
                @if (form.controls.email.touched && form.controls.email.invalid) {
                  <span class="cb-error-text">Enter the registered email address</span>
                }
              </div>

              <div class="cb-field">
                <label class="cb-label" for="otp-code">6-Digit Verification Code <span class="required-indicator">*</span></label>
                <input
                  id="otp-code"
                  type="text"
                  inputmode="numeric"
                  maxlength="6"
                  autocomplete="one-time-code"
                  class="cb-input cb-mono otp-input"
                  [class.cb-input--invalid]="form.controls.otp.touched && form.controls.otp.invalid"
                  formControlName="otp"
                  placeholder="000000" />
                @if (form.controls.otp.touched && form.controls.otp.invalid) {
                  <span class="cb-error-text">Enter the 6-digit numeric code</span>
                }
              </div>

              <button
                type="submit"
                class="cb-btn cb-btn--primary"
                style="width:100%;"
                [disabled]="submitting()">
                @if (submitting()) {
                  <mat-spinner diameter="18" />
                  <span>Verifying…</span>
                } @else {
                  <span>Verify Email</span>
                }
              </button>
            </form>

            <div class="verify-resend">
              <span class="cb-hint">Didn't receive the email? Check spam or request another.</span>
              <button
                type="button"
                class="cb-btn cb-btn--secondary cb-btn--sm"
                [disabled]="resending() || cooldown() > 0"
                (click)="onResend()">
                @if (cooldown() > 0) {
                  <span>Resend in {{ cooldown() }}s</span>
                } @else if (resending()) {
                  <span>Sending…</span>
                } @else {
                  <span>Resend OTP</span>
                }
              </button>
            </div>

            <footer class="verify-footer">
              <a routerLink="/login" class="verify-footer__link">Back to Sign In</a>
              <a routerLink="/register" class="verify-footer__link">Register another email</a>
            </footer>
          }
        </div>
      </main>
    </div>
  `,
  styles: [`
    .verify-card {
      width: 100%;
      max-width: 460px;
      display: flex;
      flex-direction: column;
      gap: var(--cb-space-lg);
      background: var(--cb-surface);
      border: 1px solid var(--cb-border);
      border-radius: var(--cb-radius-lg);
      padding: var(--cb-space-xxl);
      box-shadow: var(--cb-shadow-2);

      @media (max-width: 600px) {
        padding: var(--cb-space-xl);
      }

      &__mobile-brand {
        display: none;
        align-items: center;
        gap: 10px;
        @media (max-width: 900px) { display: flex; }
      }
      &__title {
        font-family: var(--cb-font-display);
        font-size: 30px;
        font-weight: 500;
        color: var(--cb-ink);
        margin-top: 4px;
      }
      &__subtitle { font-size: 14px; color: var(--cb-ink-secondary); margin-top: 4px; }
    }

    .verify-form { display: flex; flex-direction: column; gap: var(--cb-space-md); }
    .otp-input { letter-spacing: 0.35em; font-size: 18px; font-weight: 600; text-align: center; }

    .verify-resend {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-top: 8px;
    }

    .verify-footer {
      display: flex;
      justify-content: space-between;
      padding-top: var(--cb-space-sm);
      border-top: 1px solid var(--cb-border);
      font-size: 13.5px;

      &__link { color: var(--cb-primary); text-decoration: none; font-weight: 500; &:hover { text-decoration: underline; } }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VerifyEmailComponent implements OnInit, OnDestroy {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly onboardingState = inject(OnboardingStateService);
  private readonly notification = inject(NotificationService);

  readonly submitting = signal(false);
  readonly resending = signal(false);
  readonly verified = signal(false);
  readonly cooldown = signal(0);
  readonly errorMessage = signal<string | null>(null);
  readonly statusMessage = signal<string | null>(null);

  private timerId?: ReturnType<typeof setInterval>;

  readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    otp: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });

  ngOnInit(): void {
    const queryEmail = this.route.snapshot.queryParamMap.get('email');
    const stateEmail = this.onboardingState.pendingEmail();
    const initialEmail = queryEmail || stateEmail || '';
    if (initialEmail) {
      this.form.controls.email.setValue(initialEmail);
      this.statusMessage.set(`A 6-digit verification code was sent to ${initialEmail}.`);
      this.startCooldown(30);
    }
  }

  ngOnDestroy(): void {
    if (this.timerId) {
      clearInterval(this.timerId);
    }
  }

  onVerify(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.errorMessage.set(null);
    this.statusMessage.set(null);
    this.submitting.set(true);

    const { email, otp } = this.form.getRawValue();
    this.auth.verifyEmail({ email: email.trim(), otp: otp.trim() }).subscribe({
      next: () => {
        this.submitting.set(false);
        this.verified.set(true);
        this.onboardingState.clear();
        this.notification.success('Email verified. You may now sign in.');
      },
      error: (err: ApiError) => {
        this.submitting.set(false);
        this.errorMessage.set(err?.message || 'Verification failed. Check your code and remaining attempts.');
      },
    });
  }

  onResend(): void {
    const emailCtrl = this.form.controls.email;
    if (emailCtrl.invalid) {
      emailCtrl.markAsTouched();
      this.errorMessage.set('Enter a valid email address before requesting a new code.');
      return;
    }

    this.errorMessage.set(null);
    this.statusMessage.set(null);
    this.resending.set(true);

    this.auth.resendOtp({ email: emailCtrl.value.trim() }).subscribe({
      next: res => {
        this.resending.set(false);
        this.statusMessage.set(res.message || 'A new verification code has been sent to your email.');
        this.startCooldown(30);
      },
      error: (err: ApiError) => {
        this.resending.set(false);
        this.errorMessage.set(err?.message || 'Unable to resend verification code right now.');
      },
    });
  }

  private startCooldown(seconds: number): void {
    if (this.timerId) clearInterval(this.timerId);
    this.cooldown.set(seconds);
    this.timerId = setInterval(() => {
      const next = this.cooldown() - 1;
      this.cooldown.set(Math.max(0, next));
      if (next <= 0 && this.timerId) {
        clearInterval(this.timerId);
        this.timerId = undefined;
      }
    }, 1000);
  }
}
