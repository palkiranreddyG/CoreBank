import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  computed,
  OnInit,
  DestroyRef,
} from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip.component';

import { CustomersService } from '../../../core/api/customers.service';
import { CustomerProfile, UpdateCustomerProfileRequest } from '../../../core/api/customer.models';
import { AuthService } from '../../../core/auth/auth.service';
import { NotificationService } from '../../../core/services/notification.service';

@Component({
  selector: 'app-customer-profile',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    DatePipe,
    RouterLink,
    MatIconModule,
    MatProgressSpinnerModule,
    PageHeaderComponent,
    LoadingSkeletonComponent,
    ErrorStateComponent,
    StatusChipComponent,
  ],
  template: `
    <div class="profile-container cb-page-enter">
      <app-page-header
        eyebrow="Identity"
        title="My Profile"
        subtitle="View and update your personal contact information">
        <div actions>
          <a routerLink="/app/security" class="cb-btn cb-btn--secondary cb-btn--sm">
            <mat-icon aria-hidden="true">shield</mat-icon>
            <span>Security &amp; MPIN</span>
          </a>
        </div>
      </app-page-header>

      @if (loading()) {
        <app-loading-skeleton type="card" [rows]="2" />
      }

      @if (!loading() && loadError()) {
        <app-error-state title="Could not load profile" [message]="loadError()!" (retry)="loadProfile()" />
      }

      @if (!loading() && !loadError() && profile(); as p) {
        <div class="profile-layout">
          <aside class="cb-card profile-meta" aria-label="Account summary">
            <h2 class="section-title">Account Summary</h2>
            <dl class="profile-dl">
              <div class="profile-dl__row">
                <dt>Email</dt>
                <dd>{{ authEmail() || '—' }}</dd>
              </div>
              <div class="profile-dl__row">
                <dt>Status</dt>
                <dd><app-status-chip [status]="p.status" /></dd>
              </div>
              <div class="profile-dl__row">
                <dt>Member Since</dt>
                <dd>{{ p.createdAt | date:'dd MMMM yyyy' }}</dd>
              </div>
              @if (p.dateOfBirth) {
                <div class="profile-dl__row">
                  <dt>Date of Birth</dt>
                  <dd>{{ p.dateOfBirth | date:'dd MMMM yyyy' }}</dd>
                </div>
              }
              @if (p.occupation) {
                <div class="profile-dl__row">
                  <dt>Occupation</dt>
                  <dd>{{ p.occupation }}</dd>
                </div>
              }
              @if (p.incomeBand) {
                <div class="profile-dl__row">
                  <dt>Income Band</dt>
                  <dd>{{ p.incomeBand }}</dd>
                </div>
              }
            </dl>
          </aside>

          <section class="cb-card profile-form-card" aria-label="Edit personal information">
            <h2 class="section-title">Personal Information</h2>

            @if (saveError()) {
              <div class="cb-banner cb-banner--error" role="alert">
                <mat-icon aria-hidden="true">error_outline</mat-icon>
                <span>{{ saveError() }}</span>
              </div>
            }

            <form [formGroup]="form" (ngSubmit)="saveProfile()" class="profile-form" novalidate>
              <div class="cb-field">
                <label class="cb-label" for="profName">Full Name <span class="required-indicator">*</span></label>
                <input
                  id="profName"
                  type="text"
                  class="cb-input"
                  [class.cb-input--invalid]="form.controls.fullName.invalid && form.controls.fullName.touched"
                  formControlName="fullName"
                  maxlength="120" />
                @if (form.controls.fullName.invalid && form.controls.fullName.touched) {
                  <span class="cb-error-text">Full name is required (max 120 characters).</span>
                }
              </div>

              <div class="cb-field">
                <label class="cb-label" for="profPhone">Phone <span class="required-indicator">*</span></label>
                <input
                  id="profPhone"
                  type="tel"
                  class="cb-input cb-tabular"
                  [class.cb-input--invalid]="form.controls.phone.invalid && form.controls.phone.touched"
                  formControlName="phone"
                  maxlength="20" />
                @if (form.controls.phone.hasError('phoneConflict')) {
                  <span class="cb-error-text">{{ form.controls.phone.getError('phoneConflict') }}</span>
                } @else if (form.controls.phone.invalid && form.controls.phone.touched) {
                  <span class="cb-error-text">Phone number must be between 7 and 20 characters.</span>
                }
              </div>

              <div class="cb-field">
                <label class="cb-label" for="profAddress">Address</label>
                <textarea
                  id="profAddress"
                  class="cb-textarea"
                  [class.cb-input--invalid]="form.controls.address.invalid && form.controls.address.touched"
                  formControlName="address"
                  rows="3"
                  maxlength="300"></textarea>
                @if (form.controls.address.invalid && form.controls.address.touched) {
                  <span class="cb-error-text">Address cannot exceed 300 characters.</span>
                }
              </div>

              <div class="form-actions">
                <button
                  type="submit"
                  class="cb-btn cb-btn--primary"
                  [disabled]="saving() || form.invalid || !form.dirty">
                  @if (saving()) {
                    <mat-spinner diameter="16" />
                    <span>Saving…</span>
                  } @else {
                    <span>Save Changes</span>
                  }
                </button>
                <button
                  type="button"
                  class="cb-btn cb-btn--secondary"
                  [disabled]="saving() || !form.dirty"
                  (click)="resetForm()">
                  Cancel
                </button>
              </div>
            </form>
          </section>
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .profile-layout { display: grid; grid-template-columns: 320px 1fr; gap: var(--cb-space-xl); align-items: start; @media (max-width: 820px) { grid-template-columns: 1fr; } }
    .section-title { font-family: var(--cb-font-display); font-size: 22px; font-weight: 500; letter-spacing: -0.015em; margin-bottom: 14px; }
    .profile-dl { margin: 0; }
    .profile-dl__row {
      display: flex; flex-direction: column; gap: 4px;
      padding: 12px 0; border-bottom: 1px solid var(--cb-border);
      &:last-child { border-bottom: none; }
      dt { font-size: 11.5px; font-weight: 600; color: var(--cb-ink-muted); text-transform: uppercase; letter-spacing: 0.08em; }
      dd { font-size: 14px; color: var(--cb-ink); margin: 0; word-break: break-word; }
    }
    .profile-form { display: flex; flex-direction: column; gap: var(--cb-space-md); }
    .form-actions { display: flex; gap: 10px; padding-top: 6px; }
  `],
})
export class CustomerProfileComponent implements OnInit {
  private readonly customersService = inject(CustomersService);
  private readonly authService = inject(AuthService);
  private readonly notificationService = inject(NotificationService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly profile = computed(() => this.customersService.profile());
  readonly loading = computed(() => this.customersService.loading());
  readonly loadError = computed(() => this.customersService.error());
  readonly authEmail = computed(() => this.authService.currentUser()?.email ?? '');

  readonly saving = signal(false);
  readonly saveError = signal<string | null>(null);

  readonly form = this.fb.group({
    fullName: this.fb.control('', [Validators.required, Validators.maxLength(120)]),
    phone: this.fb.control('', [Validators.required, Validators.minLength(7), Validators.maxLength(20)]),
    address: this.fb.control('', [Validators.maxLength(300)]),
  });

  ngOnInit(): void {
    this.loadProfile();
  }

  loadProfile(): void {
    this.customersService.getProfile().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: p => this.patchForm(p),
      error: () => {},
    });
  }

  private patchForm(p: CustomerProfile): void {
    this.form.patchValue({
      fullName: p.fullName,
      phone: p.phone,
      address: p.address ?? '',
    });
    this.form.markAsPristine();
    this.form.markAsUntouched();
  }

  resetForm(): void {
    const p = this.profile();
    if (p) this.patchForm(p);
    this.saveError.set(null);
  }

  saveProfile(): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.saveError.set(null);
    this.form.controls.phone.setErrors(null);

    const req: UpdateCustomerProfileRequest = {
      fullName: this.form.controls.fullName.value.trim(),
      phone: this.form.controls.phone.value.trim(),
      address: this.form.controls.address.value.trim() || undefined,
    };

    this.customersService.updateProfile(req).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: updated => {
        this.saving.set(false);
        this.patchForm(updated);
        this.notificationService.success('Profile updated successfully.');
      },
      error: err => {
        this.saving.set(false);
        const status = err.status;
        const msg = err.error?.message ?? err.message ?? 'Failed to update profile.';

        if (status === 409) {
          const conflictMsg = msg || 'Phone number is already registered to another customer.';
          this.form.controls.phone.setErrors({ phoneConflict: conflictMsg });
          this.saveError.set(conflictMsg);
        } else if (err.error?.fieldErrors && Array.isArray(err.error.fieldErrors)) {
          for (const fe of err.error.fieldErrors) {
            const ctrl = this.form.get(fe.field);
            if (ctrl) ctrl.setErrors({ server: fe.message });
          }
          this.saveError.set(msg);
        } else {
          this.saveError.set(msg);
        }
      },
    });
  }
}
