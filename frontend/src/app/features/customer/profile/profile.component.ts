import {
  Component, ChangeDetectionStrategy, inject, signal, computed, OnInit, DestroyRef
} from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule, NonNullableFormBuilder, Validators } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';

import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { NotificationService } from '../../../core/services/notification.service';
import { CustomersService } from '../../../core/api/customers.service';
import { CustomerProfile, UpdateCustomerProfileRequest } from '../../../core/api/customer.models';

@Component({
  selector: 'app-customer-profile',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, ReactiveFormsModule, DatePipe,
    MatIconModule, MatButtonModule,
    PageHeaderComponent, LoadingSkeletonComponent, ErrorStateComponent,
  ],
  template: `
    <app-page-header eyebrow="Customer" title="My Profile" subtitle="View and update your personal information" />

    <div class="profile-container">
      <!-- Loading -->
      @if (loading()) {
        <app-loading-skeleton type="line" [rows]="6" />
      }

      <!-- Error loading profile -->
      @if (!loading() && loadError()) {
        <app-error-state title="Could not load profile" [message]="loadError()!" (retry)="loadProfile()" />
      }

      <!-- Profile form -->
      @if (!loading() && !loadError() && profile(); as p) {
        <div class="profile-layout">
          <!-- Read-only info card -->
          <section class="profile-info-card" aria-label="Account information">
            <h2 class="profile-section-title">Account Details</h2>
            <dl class="profile-dl">
              <div class="profile-dl__row">
                <dt>Email</dt>
                <dd>{{ p.userId ? '' : '' }}{{ authEmail() }}</dd>
              </div>
              <div class="profile-dl__row">
                <dt>Status</dt>
                <dd>
                  <span class="status-chip-inline status-chip-inline--{{ p.status.toLowerCase() }}">
                    {{ p.status }}
                  </span>
                </dd>
              </div>
              <div class="profile-dl__row">
                <dt>Member since</dt>
                <dd>{{ p.createdAt | date:'dd MMMM yyyy' }}</dd>
              </div>
              @if (p.dateOfBirth) {
                <div class="profile-dl__row">
                  <dt>Date of birth</dt>
                  <dd>{{ p.dateOfBirth | date:'dd MMMM yyyy' }}</dd>
                </div>
              }
            </dl>
          </section>

          <!-- Edit form -->
          <section class="profile-form-card" aria-label="Edit profile">
            <h2 class="profile-section-title">Personal Information</h2>

            @if (saveError()) {
              <div class="status-banner status-banner--error" role="alert" aria-live="assertive">
                <mat-icon class="status-banner__icon">error_outline</mat-icon>
                <div class="status-banner__content">
                  <strong>Update Failed</strong>
                  <p>{{ saveError() }}</p>
                </div>
              </div>
            }

            <form [formGroup]="form" (ngSubmit)="saveProfile()" novalidate class="profile-form">
              <!-- Full name -->
              <div class="form-group">
                <label for="fullName" class="form-label">
                  Full Name <span class="required-indicator" aria-hidden="true">*</span>
                </label>
                <input
                  id="fullName"
                  type="text"
                  formControlName="fullName"
                  class="form-input"
                  [class.form-input--invalid]="form.controls.fullName.touched && form.controls.fullName.invalid"
                  autocomplete="name" />
                @if (form.controls.fullName.touched && form.controls.fullName.invalid) {
                  <span class="form-error" role="alert">
                    @if (form.controls.fullName.hasError('required')) { Full name is required. }
                    @else if (form.controls.fullName.hasError('maxlength')) { Cannot exceed 120 characters. }
                  </span>
                }
              </div>

              <!-- Phone -->
              <div class="form-group">
                <label for="phone" class="form-label">
                  Phone <span class="required-indicator" aria-hidden="true">*</span>
                </label>
                <input
                  id="phone"
                  type="tel"
                  formControlName="phone"
                  class="form-input"
                  [class.form-input--invalid]="form.controls.phone.touched && form.controls.phone.invalid"
                  autocomplete="tel" />
                @if (form.controls.phone.touched && form.controls.phone.invalid) {
                  <span class="form-error" role="alert">
                    @if (form.controls.phone.hasError('required')) { Phone number is required. }
                    @else if (form.controls.phone.hasError('minlength') || form.controls.phone.hasError('maxlength')) { Must be 7–20 characters. }
                    @else if (form.controls.phone.hasError('phoneConflict')) { {{ form.controls.phone.getError('phoneConflict') }} }
                  </span>
                }
              </div>

              <!-- Address -->
              <div class="form-group">
                <label for="address" class="form-label">Address</label>
                <textarea
                  id="address"
                  formControlName="address"
                  class="form-input form-textarea"
                  rows="3"
                  [class.form-input--invalid]="form.controls.address.touched && form.controls.address.invalid"
                  autocomplete="street-address"></textarea>
                @if (form.controls.address.touched && form.controls.address.hasError('maxlength')) {
                  <span class="form-error" role="alert">Cannot exceed 300 characters.</span>
                }
              </div>

              <div class="form-actions">
                <button mat-flat-button color="primary" type="submit" [disabled]="form.invalid || saving() || form.pristine" class="save-btn">
                  @if (saving()) {
                    <span class="btn-content">
                      <mat-icon class="spin-icon">refresh</mat-icon>
                      <span>Saving…</span>
                    </span>
                  } @else {
                    <span class="btn-content">
                      <mat-icon>save</mat-icon>
                      <span>Save Changes</span>
                    </span>
                  }
                </button>
                <button mat-stroked-button type="button" (click)="resetForm()" [disabled]="form.pristine">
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
    .profile-container { padding: var(--cb-space-lg) var(--cb-space-xl); max-width: 900px; margin: 0 auto; }
    .profile-layout { display: grid; grid-template-columns: 1fr 2fr; gap: var(--cb-space-xl); align-items: start; }
    .profile-info-card, .profile-form-card { background: var(--cb-surface); border: 1px solid var(--cb-border); border-radius: var(--cb-radius-lg); padding: var(--cb-space-xl); }
    .profile-section-title { font-size: 16px; font-weight: 500; color: var(--cb-ink); margin: 0 0 var(--cb-space-lg) 0; }
    .profile-dl { margin: 0; }
    .profile-dl__row { display: flex; flex-direction: column; gap: 2px; padding: var(--cb-space-sm) 0; border-bottom: 1px solid var(--cb-border); }
    .profile-dl__row:last-child { border-bottom: none; }
    .profile-dl__row dt { font-size: 11px; font-weight: 500; color: var(--cb-ink-secondary); text-transform: uppercase; letter-spacing: 0.05em; }
    .profile-dl__row dd { font-size: 14px; color: var(--cb-ink); margin: 0; }
    .status-chip-inline { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 500; }
    .status-chip-inline--active { background: var(--cb-success-bg); color: var(--cb-success); }
    .status-chip-inline--frozen { background: var(--cb-warning-bg); color: #7a4600; }
    .status-chip-inline--suspended { background: var(--cb-error-bg); color: var(--cb-error); }
    .profile-form { display: flex; flex-direction: column; gap: var(--cb-space-lg); }
    .form-actions { display: flex; gap: var(--cb-space-md); padding-top: var(--cb-space-sm); }
    .form-textarea { resize: vertical; min-height: 80px; height: auto; padding: 8px 12px; }
    .save-btn { height: 44px; padding: 0 24px; border-radius: var(--cb-radius-pill); display: inline-flex; align-items: center; gap: 6px; }
    .spin-icon { animation: spin 1s linear infinite; }
    @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
    @media (max-width: 700px) {
      .profile-container { padding: var(--cb-space-md); }
      .profile-layout { grid-template-columns: 1fr; }
    }
  `],
})
export class CustomerProfileComponent implements OnInit {
  private readonly customersService = inject(CustomersService);
  private readonly notificationService = inject(NotificationService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly profile = computed(() => this.customersService.profile());
  readonly loading = computed(() => this.customersService.loading());
  readonly loadError = computed(() => this.customersService.error());

  readonly saving = signal(false);
  readonly saveError = signal<string | null>(null);
  readonly authEmail = signal<string>('');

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
      next: (p) => this.patchForm(p),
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

    // Clear any previous phoneConflict error
    this.form.controls.phone.setErrors(null);

    const req: UpdateCustomerProfileRequest = {
      fullName: this.form.controls.fullName.value.trim(),
      phone: this.form.controls.phone.value.trim(),
      address: this.form.controls.address.value.trim() || undefined,
    };

    this.customersService.updateProfile(req).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.patchForm(updated);
        this.notificationService.success('Profile updated successfully.');
      },
      error: (err) => {
        this.saving.set(false);
        const status = err.status;
        const backendMsg = err.error?.message;
        const fieldErrors: { field: string; message: string }[] = err.error?.fieldErrors ?? [];

        if (status === 409) {
          // Duplicate phone
          const msg = backendMsg ?? 'A customer with this phone number already exists.';
          this.form.controls.phone.setErrors({ phoneConflict: msg });
          this.form.controls.phone.markAsTouched();
          this.saveError.set(msg);
        } else if (fieldErrors.length > 0) {
          fieldErrors.forEach(fe => {
            const ctrl = this.form.get(fe.field);
            if (ctrl) { ctrl.setErrors({ serverError: fe.message }); ctrl.markAsTouched(); }
          });
          this.saveError.set(fieldErrors[0].message);
        } else {
          this.saveError.set(backendMsg ?? err.message ?? 'Failed to update profile.');
        }
      },
    });
  }
}
