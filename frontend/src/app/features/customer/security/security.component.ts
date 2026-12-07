import { Component, ChangeDetectionStrategy, inject, signal, computed, OnInit } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { MpinInputComponent } from '../../../shared/components/mpin-input/mpin-input.component';
import { SecurityService, CustomersService, CustomerProfile } from '../../../core/api';
import { AuthService, ApiError, NotificationService } from '../../../core';

@Component({
  selector: 'app-customer-security',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatIconModule,
    PageHeaderComponent,
    LoadingSkeletonComponent,
    MpinInputComponent,
  ],
  template: `
    <div class="sec-page cb-page-enter">
      <app-page-header
        eyebrow="Account Protection"
        title="Security Settings"
        subtitle="Manage your 6-digit transaction MPIN and account password" />

      @if (loading()) {
        <app-loading-skeleton type="card" [rows]="2" />
      } @else {
        <div class="sec-grid">
          <!-- Transaction MPIN Card -->
          <section class="cb-card" aria-labelledby="mpin-heading">
            <div class="sec-card__head">
              <div>
                <h2 id="mpin-heading" class="section-title">Transaction MPIN</h2>
                <p class="cb-hint">6-digit PIN required to authorize every outgoing transfer.</p>
              </div>
              <span class="mpin-badge" [class.mpin-badge--set]="mpinSet()">
                {{ mpinSet() ? 'Configured' : 'Not Set' }}
              </span>
            </div>

            @if (mpinError()) {
              <div class="cb-banner cb-banner--error" role="alert" style="margin-top:12px;">
                <mat-icon aria-hidden="true">error_outline</mat-icon>
                <span>{{ mpinError() }}</span>
              </div>
            }

            @if (!isKycApproved()) {
              <div class="cb-banner cb-banner--warning" role="status" style="margin-top:12px;">
                <mat-icon aria-hidden="true">lock</mat-icon>
                <span>MPIN setup unlocks automatically once your KYC is approved.</span>
              </div>
            } @else if (!mpinSet()) {
              <form [formGroup]="setMpinForm" (ngSubmit)="onSetMpin()" class="sec-form" novalidate>
                <app-mpin-input
                  inputId="sec-set-mpin"
                  label="New 6-Digit MPIN"
                  formControlName="mpin"
                  [error]="setMpinForm.controls.mpin.touched && setMpinForm.controls.mpin.invalid ? 'Enter 6 digits' : ''" />

                <app-mpin-input
                  inputId="sec-set-confirm"
                  label="Confirm 6-Digit MPIN"
                  formControlName="confirm"
                  [error]="setMpinConfirmError()" />

                <button type="submit" class="cb-btn cb-btn--primary" [disabled]="savingMpin()">
                  {{ savingMpin() ? 'Saving…' : 'Set MPIN' }}
                </button>
              </form>
            } @else {
              <form [formGroup]="changeMpinForm" (ngSubmit)="onChangeMpin()" class="sec-form" novalidate>
                <app-mpin-input
                  inputId="sec-cur-mpin"
                  label="Current 6-Digit MPIN"
                  formControlName="currentMpin"
                  [error]="changeMpinForm.controls.currentMpin.touched && changeMpinForm.controls.currentMpin.invalid ? 'Enter current 6-digit MPIN' : ''" />

                <div class="cb-field">
                  <label class="cb-label" for="sec-mpin-pwd">Account Password <span class="required-indicator">*</span></label>
                  <input id="sec-mpin-pwd" type="password" class="cb-input" formControlName="password" autocomplete="current-password" />
                </div>

                <app-mpin-input
                  inputId="sec-new-mpin"
                  label="New 6-Digit MPIN"
                  hint="Avoid repeated or sequential patterns."
                  formControlName="newMpin"
                  [error]="changeMpinForm.controls.newMpin.touched && changeMpinForm.controls.newMpin.invalid ? 'Enter 6 digits' : ''" />

                <button type="submit" class="cb-btn cb-btn--primary" [disabled]="savingMpin()">
                  {{ savingMpin() ? 'Updating…' : 'Update MPIN' }}
                </button>
              </form>
            }
          </section>

          <!-- Password Card -->
          <section class="cb-card" aria-labelledby="pwd-heading">
            <h2 id="pwd-heading" class="section-title">Change Password</h2>
            <p class="cb-hint">Updating your password revokes all active sessions and requires signing in again.</p>

            @if (pwdError()) {
              <div class="cb-banner cb-banner--error" role="alert" style="margin-top:12px;">
                <mat-icon aria-hidden="true">error_outline</mat-icon>
                <span>{{ pwdError() }}</span>
              </div>
            }

            <form [formGroup]="pwdForm" (ngSubmit)="onChangePassword()" class="sec-form" novalidate>
              <div class="cb-field">
                <label class="cb-label" for="cur-pwd">Current Password <span class="required-indicator">*</span></label>
                <input id="cur-pwd" type="password" class="cb-input" formControlName="currentPassword" autocomplete="current-password" />
              </div>

              <div class="cb-field">
                <label class="cb-label" for="new-pwd">New Password <span class="required-indicator">*</span></label>
                <input id="new-pwd" type="password" class="cb-input" formControlName="newPassword" autocomplete="new-password" />
                <span class="cb-hint">Min 10 characters with uppercase, lowercase, and a number.</span>
              </div>

              <div class="cb-field">
                <label class="cb-label" for="confirm-pwd">Confirm New Password <span class="required-indicator">*</span></label>
                <input id="confirm-pwd" type="password" class="cb-input" formControlName="confirmPassword" autocomplete="new-password" />
                @if (pwdForm.controls.confirmPassword.touched && pwdForm.controls.confirmPassword.value !== pwdForm.controls.newPassword.value) {
                  <span class="cb-error-text">Passwords do not match.</span>
                }
              </div>

              <button type="submit" class="cb-btn cb-btn--primary" [disabled]="savingPwd()">
                {{ savingPwd() ? 'Updating…' : 'Update Password' }}
              </button>
            </form>
          </section>
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .sec-grid { display: grid; grid-template-columns: 1fr 1fr; gap: var(--cb-space-xl); @media (max-width: 860px) { grid-template-columns: 1fr; } }
    .sec-card__head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
    .section-title { font-family: var(--cb-font-display); font-size: 22px; font-weight: 500; letter-spacing: -0.015em; margin-bottom: 4px; }
    .mpin-badge {
      font-size: 11px; font-weight: 600; padding: 3px 10px; border-radius: var(--cb-radius-full);
      background: var(--cb-warning-bg); color: var(--cb-warning); white-space: nowrap; flex-shrink: 0;
      &--set { background: var(--cb-success-bg); color: var(--cb-success); }
    }
    .sec-form { display: flex; flex-direction: column; gap: var(--cb-space-md); margin-top: var(--cb-space-md); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerSecurityComponent implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly securityService = inject(SecurityService);
  private readonly customersService = inject(CustomersService);
  private readonly authService = inject(AuthService);
  private readonly notification = inject(NotificationService);
  private readonly router = inject(Router);

  readonly loading = signal(true);
  readonly mpinSet = signal(false);
  readonly profile = signal<CustomerProfile | null>(null);
  readonly savingMpin = signal(false);
  readonly savingPwd = signal(false);
  readonly mpinError = signal<string | null>(null);
  readonly pwdError = signal<string | null>(null);

  readonly isKycApproved = computed(() => {
    const s = (this.profile()?.status ?? '').toUpperCase();
    return s === 'KYC_APPROVED' || s === 'ACTIVE';
  });

  readonly setMpinForm = this.fb.group({
    mpin: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
    confirm: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });

  readonly changeMpinForm = this.fb.group({
    currentMpin: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
    password: ['', [Validators.required]],
    newMpin: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });

  readonly pwdForm = this.fb.group({
    currentPassword: ['', [Validators.required]],
    newPassword: ['', [Validators.required, Validators.minLength(10), Validators.pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/)]],
    confirmPassword: ['', [Validators.required]],
  });

  readonly setMpinConfirmError = computed(() => {
    const c = this.setMpinForm.controls.confirm;
    if (c.touched && c.invalid) return 'Enter 6 digits';
    if (c.touched && c.value !== this.setMpinForm.controls.mpin.value) return 'MPIN values do not match';
    return '';
  });

  ngOnInit(): void {
    forkJoin({
      mpin: this.securityService.getMpinStatus().pipe(catchError(() => of({ mpinSet: false }))),
      profile: this.customersService.getProfile().pipe(catchError(() => of(null))),
    }).subscribe({
      next: ({ mpin, profile }) => {
        this.mpinSet.set(mpin.mpinSet);
        this.profile.set(profile);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  onSetMpin(): void {
    this.setMpinForm.markAllAsTouched();
    if (this.setMpinForm.invalid || this.setMpinConfirmError() || this.savingMpin()) return;
    this.savingMpin.set(true);
    this.mpinError.set(null);
    this.securityService.setMpin(this.setMpinForm.controls.mpin.value).subscribe({
      next: () => {
        this.savingMpin.set(false);
        this.mpinSet.set(true);
        this.setMpinForm.reset();
        this.notification.success('Transaction MPIN configured.');
      },
      error: (err: ApiError) => {
        this.savingMpin.set(false);
        this.mpinError.set(err?.message || 'Unable to set MPIN.');
      },
    });
  }

  onChangeMpin(): void {
    this.changeMpinForm.markAllAsTouched();
    if (this.changeMpinForm.invalid || this.savingMpin()) return;
    this.savingMpin.set(true);
    this.mpinError.set(null);
    const v = this.changeMpinForm.getRawValue();
    this.securityService.changeMpin(v).subscribe({
      next: () => {
        this.savingMpin.set(false);
        this.changeMpinForm.reset();
        this.notification.success('Transaction MPIN updated.');
      },
      error: (err: ApiError) => {
        this.savingMpin.set(false);
        this.mpinError.set(err?.message || 'Unable to update MPIN.');
      },
    });
  }

  onChangePassword(): void {
    this.pwdForm.markAllAsTouched();
    const v = this.pwdForm.getRawValue();
    if (this.pwdForm.invalid || v.newPassword !== v.confirmPassword || this.savingPwd()) return;
    this.savingPwd.set(true);
    this.pwdError.set(null);
    this.securityService
      .changePassword({ currentPassword: v.currentPassword, newPassword: v.newPassword })
      .subscribe({
        next: () => {
          this.savingPwd.set(false);
          this.notification.success('Password updated. Please sign in again.');
          this.authService.clearSession();
          this.router.navigate(['/login']);
        },
        error: (err: ApiError) => {
          this.savingPwd.set(false);
          this.pwdError.set(err?.message || 'Unable to update password.');
        },
      });
  }
}
