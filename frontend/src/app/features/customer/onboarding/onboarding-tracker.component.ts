import {
  Component,
  ChangeDetectionStrategy,
  inject,
  input,
  output,
  signal,
  computed,
  OnInit,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import {
  CustomersService,
  CustomerProfile,
  KycService,
  KycStatusResponse,
  KycDocumentType,
  SecurityService,
  ApiError,
  NotificationService,
} from '../../../core';
import { StepperComponent, StepItem } from '../../../shared/components/stepper/stepper.component';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip.component';
import { MpinInputComponent } from '../../../shared/components/mpin-input/mpin-input.component';

const MAX_KYC_BYTES = 1_048_576; // 1 MB
const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'application/pdf'];

@Component({
  selector: 'app-onboarding-tracker',
  standalone: true,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    MatIconModule,
    MatProgressSpinnerModule,
    StepperComponent,
    StatusChipComponent,
    MpinInputComponent,
  ],
  template: `
    <section class="cb-card onboarding-card cb-page-enter" aria-label="Account Onboarding & KYC Status">
      <div class="onboarding-card__top">
        <div>
          <p class="cb-eyebrow">Simulated Onboarding &amp; KYC</p>
          <h2 class="onboarding-card__title">{{ headingText() }}</h2>
          <p class="onboarding-card__sub">
            Transfers and account opening unlock once your simulated KYC is approved and your MPIN is configured.
          </p>
        </div>
        <app-status-chip [status]="customerStatus()" />
      </div>

      <app-stepper [steps]="steps" [activeIndex]="activeStepIndex()" />

      @if (errorBanner()) {
        <div class="cb-banner cb-banner--error" role="alert" aria-live="assertive">
          <mat-icon aria-hidden="true">error_outline</mat-icon>
          <span>{{ errorBanner() }}</span>
        </div>
      }

      <!-- 1. Profile Completion Step -->
      @if (customerStatus() === 'EMAIL_VERIFIED') {
        <div class="onboarding-panel">
          <h3 class="onboarding-panel__title">Complete Your Customer Profile</h3>
          <p class="cb-hint" style="margin-bottom: 14px;">
            Provide your residential address, occupation, and income band before submitting KYC.
          </p>

          <form [formGroup]="profileForm" (ngSubmit)="submitProfile()" class="onboarding-form" novalidate>
            <div class="cb-field">
              <label class="cb-label" for="ob-address">Residential Address <span class="required-indicator">*</span></label>
              <textarea
                id="ob-address"
                class="cb-textarea"
                formControlName="address"
                placeholder="Flat / Street, City, PIN"></textarea>
              @if (profileForm.controls.address.touched && profileForm.controls.address.invalid) {
                <span class="cb-error-text">Address is required (max 300 characters)</span>
              }
            </div>

            <div class="onboarding-row">
              <div class="cb-field">
                <label class="cb-label" for="ob-occupation">Occupation <span class="required-indicator">*</span></label>
                <input
                  id="ob-occupation"
                  type="text"
                  class="cb-input"
                  formControlName="occupation"
                  placeholder="e.g. Software Engineer" />
                @if (profileForm.controls.occupation.touched && profileForm.controls.occupation.invalid) {
                  <span class="cb-error-text">Occupation is required</span>
                }
              </div>

              <div class="cb-field">
                <label class="cb-label" for="ob-income">Annual Income Band <span class="required-indicator">*</span></label>
                <select id="ob-income" class="cb-select" formControlName="incomeBand">
                  <option value="">Select income band</option>
                  <option value="UNDER_5L">Under ₹5 Lakhs</option>
                  <option value="5L_10L">₹5 Lakhs – ₹10 Lakhs</option>
                  <option value="10L_25L">₹10 Lakhs – ₹25 Lakhs</option>
                  <option value="25L_PLUS">₹25 Lakhs+</option>
                </select>
                @if (profileForm.controls.incomeBand.touched && profileForm.controls.incomeBand.invalid) {
                  <span class="cb-error-text">Select an income band</span>
                }
              </div>
            </div>

            <div class="onboarding-actions">
              <button type="submit" class="cb-btn cb-btn--primary" [disabled]="busy()">
                @if (busy()) {
                  <mat-spinner diameter="16" />
                  <span>Saving Profile…</span>
                } @else {
                  <span>Save &amp; Continue to KYC</span>
                }
              </button>
            </div>
          </form>
        </div>
      }

      <!-- 2. KYC Submission / Resubmission Step -->
      @if (customerStatus() === 'PROFILE_COMPLETE' || customerStatus() === 'KYC_REJECTED') {
        <div class="onboarding-panel">
          @if (customerStatus() === 'KYC_REJECTED') {
            <div class="cb-banner cb-banner--error" role="alert">
              <mat-icon aria-hidden="true">gpp_bad</mat-icon>
              <div>
                <strong>Previous KYC Rejected</strong>
                <p>{{ kycStatus()?.latestSubmission?.rejectionReason || 'Please verify your document details and resubmit.' }}</p>
              </div>
            </div>
          }

          <h3 class="onboarding-panel__title">
            {{ customerStatus() === 'KYC_REJECTED' ? 'Resubmit Simulated KYC' : 'Submit Simulated KYC' }}
          </h3>
          <p class="cb-hint" style="margin-bottom: 14px;">
            Simulated verification only — enter any synthetic document identifier. Optional supporting document: PNG, JPG, or PDF up to 1 MB.
          </p>

          <form [formGroup]="kycForm" (ngSubmit)="submitKyc()" class="onboarding-form" novalidate>
            <div class="onboarding-row">
              <div class="cb-field">
                <label class="cb-label" for="kyc-doc-type">Document Type <span class="required-indicator">*</span></label>
                <select id="kyc-doc-type" class="cb-select" formControlName="documentType">
                  <option value="PAN">PAN Card (Simulated)</option>
                  <option value="AADHAAR">Aadhaar Card (Simulated)</option>
                  <option value="PASSPORT">Passport (Simulated)</option>
                  <option value="DRIVING_LICENCE">Driving Licence (Simulated)</option>
                </select>
              </div>

              <div class="cb-field">
                <label class="cb-label" for="kyc-doc-num">Document Number <span class="required-indicator">*</span></label>
                <input
                  id="kyc-doc-num"
                  type="text"
                  class="cb-input cb-mono"
                  formControlName="documentNumber"
                  placeholder="e.g. ABCDE1234F" />
                @if (kycForm.controls.documentNumber.touched && kycForm.controls.documentNumber.invalid) {
                  <span class="cb-error-text">Document number must be 4–30 characters</span>
                }
              </div>
            </div>

            <div class="cb-field">
              <label class="cb-label" for="kyc-file">Supporting Document (Optional, max 1 MB)</label>
              <div class="file-drop">
                <input
                  id="kyc-file"
                  type="file"
                  accept=".png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf"
                  (change)="onFileSelected($event)" />
                @if (selectedFile()) {
                  <span class="cb-hint">{{ selectedFile()!.name }} ({{ (selectedFile()!.size / 1024).toFixed(1) }} KB)</span>
                }
              </div>
              @if (fileError()) {
                <span class="cb-error-text" role="alert">{{ fileError() }}</span>
              }
            </div>

            <div class="onboarding-actions">
              <button type="submit" class="cb-btn cb-btn--primary" [disabled]="busy() || !!fileError()">
                @if (busy()) {
                  <mat-spinner diameter="16" />
                  <span>Submitting KYC…</span>
                } @else {
                  <span>Submit KYC for Review</span>
                }
              </button>
            </div>
          </form>
        </div>
      }

      <!-- 3. KYC Pending Review -->
      @if (customerStatus() === 'KYC_PENDING') {
        <div class="onboarding-panel">
          <div class="cb-banner cb-banner--warning" role="status">
            <mat-icon aria-hidden="true">hourglass_top</mat-icon>
            <div>
              <strong>Simulated KYC Under Review</strong>
              <p>
                An administrator must approve your submission before your first Savings account is opened and transfers are enabled.
              </p>
            </div>
          </div>

          @if (kycStatus()?.latestSubmission; as sub) {
            <div class="receipt-grid">
              <div class="receipt-row">
                <span class="receipt-label">Document Type</span>
                <span class="receipt-value">{{ sub.documentType }}</span>
              </div>
              <div class="receipt-row">
                <span class="receipt-label">Document Number</span>
                <span class="receipt-value"><code>{{ sub.maskedDocumentNumber }}</code></span>
              </div>
              <div class="receipt-row">
                <span class="receipt-label">Submitted</span>
                <span class="receipt-value">{{ sub.submittedAt | date:'medium' }}</span>
              </div>
            </div>
          }

          <div class="onboarding-actions" style="margin-top: 14px;">
            <button type="button" class="cb-btn cb-btn--secondary" (click)="refreshStatus()" [disabled]="busy()">
              <mat-icon aria-hidden="true">refresh</mat-icon>
              <span>Refresh KYC Status</span>
            </button>
          </div>
        </div>
      }

      <!-- 4. Post-KYC MPIN Setup -->
      @if (isKycApproved() && mpinSet() === false) {
        <div class="onboarding-panel">
          <div class="cb-banner cb-banner--success" role="status">
            <mat-icon aria-hidden="true">verified</mat-icon>
            <div>
              <strong>KYC Approved — One Final Step</strong>
              <p>Configure a 6-digit Transaction MPIN to authorize transfers from your account.</p>
            </div>
          </div>

          <form [formGroup]="mpinForm" (ngSubmit)="submitMpin()" class="onboarding-form" novalidate>
            <div class="onboarding-row">
              <app-mpin-input
                inputId="setup-mpin"
                label="Choose 6-Digit MPIN"
                hint="Avoid repeated (111111) or sequential (123456) digits."
                formControlName="mpin"
                [error]="mpinError()" />

              <app-mpin-input
                inputId="setup-mpin-confirm"
                label="Confirm 6-Digit MPIN"
                hint="Re-enter the same 6 digits."
                formControlName="confirmMpin"
                [error]="confirmMpinError()" />
            </div>

            <div class="onboarding-actions">
              <button type="submit" class="cb-btn cb-btn--primary" [disabled]="busy()">
                @if (busy()) {
                  <mat-spinner diameter="16" />
                  <span>Setting MPIN…</span>
                } @else {
                  <span>Save Transaction MPIN</span>
                }
              </button>
            </div>
          </form>
        </div>
      }
    </section>
  `,
  styles: [`
    .onboarding-card {
      display: flex;
      flex-direction: column;
      gap: var(--cb-space-lg);
      margin-bottom: var(--cb-space-xl);

      &__top {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 12px;
        flex-wrap: wrap;
      }
      &__title {
        font-family: var(--cb-font-display);
        font-size: 24px;
        font-weight: 500;
        color: var(--cb-ink);
        margin-top: 4px;
      }
      &__sub { font-size: 14px; color: var(--cb-ink-secondary); margin-top: 4px; }
    }

    .onboarding-panel {
      padding-top: var(--cb-space-md);
      border-top: 1px solid var(--cb-border);
      &__title {
        font-family: var(--cb-font-display);
        font-size: 19px;
        font-weight: 500;
        margin-bottom: 4px;
      }
    }

    .onboarding-form { display: flex; flex-direction: column; gap: var(--cb-space-md); }
    .onboarding-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--cb-space-md);
      @media (max-width: 640px) { grid-template-columns: 1fr; }
    }
    .onboarding-actions { display: flex; gap: 10px; flex-wrap: wrap; }
    .file-drop {
      padding: 12px;
      border: 1px dashed var(--cb-border-strong);
      border-radius: var(--cb-radius-sm);
      background: var(--cb-surface-tint);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OnboardingTrackerComponent implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly customersService = inject(CustomersService);
  private readonly kycService = inject(KycService);
  private readonly securityService = inject(SecurityService);
  private readonly notification = inject(NotificationService);

  readonly profile = input<CustomerProfile | null>(null);
  readonly mpinSet = input<boolean | null>(null);
  readonly updated = output<void>();

  readonly kycStatus = signal<KycStatusResponse | null>(null);
  readonly busy = signal(false);
  readonly errorBanner = signal<string | null>(null);
  readonly selectedFile = signal<File | null>(null);
  readonly fileError = signal<string | null>(null);

  readonly steps: StepItem[] = [
    { id: 'reg', label: 'Registered' },
    { id: 'email', label: 'Email Verified' },
    { id: 'profile', label: 'Profile' },
    { id: 'kyc', label: 'KYC Review' },
    { id: 'done', label: 'Approved' },
  ];

  readonly customerStatus = computed(
    () => this.kycStatus()?.customerStatus || this.profile()?.status || 'EMAIL_VERIFIED'
  );

  readonly isKycApproved = computed(() => {
    const s = this.customerStatus().toUpperCase();
    return s === 'KYC_APPROVED' || s === 'ACTIVE';
  });

  readonly activeStepIndex = computed(() => {
    switch (this.customerStatus().toUpperCase()) {
      case 'PENDING_EMAIL': return 0;
      case 'EMAIL_VERIFIED': return 1;
      case 'PROFILE_COMPLETE': return 2;
      case 'KYC_PENDING':
      case 'KYC_REJECTED': return 3;
      case 'KYC_APPROVED':
      case 'ACTIVE': return 4;
      default: return 1;
    }
  });

  readonly headingText = computed(() => {
    if (this.isKycApproved() && this.mpinSet() === false) {
      return 'Set Your Transaction MPIN';
    }
    switch (this.customerStatus().toUpperCase()) {
      case 'EMAIL_VERIFIED': return 'Complete Your Profile';
      case 'PROFILE_COMPLETE': return 'Submit KYC Verification';
      case 'KYC_PENDING': return 'KYC Verification Pending';
      case 'KYC_REJECTED': return 'KYC Resubmission Required';
      default: return 'Onboarding Progress';
    }
  });

  readonly profileForm = this.fb.group({
    address: ['', [Validators.required, Validators.maxLength(300)]],
    occupation: ['', [Validators.required, Validators.maxLength(100)]],
    incomeBand: ['', [Validators.required]],
  });

  readonly kycForm = this.fb.group({
    documentType: ['PAN' as KycDocumentType, [Validators.required]],
    documentNumber: ['', [Validators.required, Validators.minLength(4), Validators.maxLength(30)]],
  });

  readonly mpinForm = this.fb.group({
    mpin: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
    confirmMpin: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });

  readonly mpinError = computed(() => {
    const c = this.mpinForm.controls.mpin;
    return c.touched && c.invalid ? 'Enter 6 numeric digits' : '';
  });

  readonly confirmMpinError = computed(() => {
    const c = this.mpinForm.controls.confirmMpin;
    if (c.touched && c.invalid) return 'Enter 6 numeric digits';
    if (c.touched && c.value !== this.mpinForm.controls.mpin.value) {
      return 'MPIN values do not match';
    }
    return '';
  });

  ngOnInit(): void {
    const p = this.profile();
    if (p?.address) {
      this.profileForm.controls.address.setValue(p.address);
    }
    this.refreshStatus(false);
  }

  refreshStatus(emit = true): void {
    this.kycService.getStatus().subscribe({
      next: res => {
        this.kycStatus.set(res);
        if (emit) this.updated.emit();
      },
      error: () => {},
    });
  }

  onFileSelected(event: Event): void {
    this.fileError.set(null);
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0] ?? null;
    if (!file) {
      this.selectedFile.set(null);
      return;
    }
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      this.fileError.set('Only PNG, JPG, or PDF files are accepted.');
      this.selectedFile.set(null);
      return;
    }
    if (file.size > MAX_KYC_BYTES) {
      this.fileError.set('Document file must be 1 MB or smaller.');
      this.selectedFile.set(null);
      return;
    }
    this.selectedFile.set(file);
  }

  submitProfile(): void {
    if (this.profileForm.invalid || this.busy()) {
      this.profileForm.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    this.errorBanner.set(null);
    const v = this.profileForm.getRawValue();
    this.customersService
      .completeProfile({
        address: v.address.trim(),
        occupation: v.occupation.trim(),
        incomeBand: v.incomeBand,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.notification.success('Profile completed. Next step: simulated KYC.');
          this.refreshStatus(true);
        },
        error: (err: ApiError) => {
          this.busy.set(false);
          this.errorBanner.set(err?.message || 'Unable to save profile details.');
        },
      });
  }

  submitKyc(): void {
    if (this.kycForm.invalid || this.fileError() || this.busy()) {
      this.kycForm.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    this.errorBanner.set(null);
    const v = this.kycForm.getRawValue();
    this.kycService
      .submitKyc(v.documentType, v.documentNumber.trim(), this.selectedFile())
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.notification.success('Simulated KYC submitted for review.');
          this.refreshStatus(true);
        },
        error: (err: ApiError) => {
          this.busy.set(false);
          this.errorBanner.set(err?.message || 'Unable to submit KYC.');
        },
      });
  }

  submitMpin(): void {
    this.mpinForm.markAllAsTouched();
    if (
      this.mpinForm.invalid ||
      this.mpinForm.controls.mpin.value !== this.mpinForm.controls.confirmMpin.value ||
      this.busy()
    ) {
      return;
    }
    this.busy.set(true);
    this.errorBanner.set(null);
    this.securityService.setMpin(this.mpinForm.controls.mpin.value).subscribe({
      next: () => {
        this.busy.set(false);
        this.notification.success('6-digit transaction MPIN configured.');
        this.updated.emit();
      },
      error: (err: ApiError) => {
        this.busy.set(false);
        this.errorBanner.set(err?.message || 'Unable to set MPIN.');
      },
    });
  }
}
