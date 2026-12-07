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
import { Router } from '@angular/router';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { switchMap } from 'rxjs';
import {
  CustomersService,
  CustomerProfile,
  Account,
  KycService,
  KycStatusResponse,
  KycDocumentType,
  ApiError,
  NotificationService,
} from '../../../core';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip.component';
import { MoneyComponent } from '../../../shared/components/money/money.component';
import { MaskedAccountPipe } from '../../../shared/pipes/masked-account.pipe';

const MAX_KYC_BYTES = 1_048_576; // 1 MB
const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'application/pdf'];
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const PIN_REGEX = /^[1-9][0-9]{5}$/;

export const INDIAN_STATES: readonly string[] = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
  'Delhi (NCT)', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh',
  'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram',
  'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan',
  'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh',
  'Uttarakhand', 'West Bengal', 'Chandigarh',
];

function ovdNumberValidator(control: AbstractControl): ValidationErrors | null {
  const parent = control.parent;
  if (!parent) return null;
  const ovdType = parent.get('ovdType')?.value as string;
  const val = String(control.value || '').trim().toUpperCase();
  if (!val) return null;

  switch (ovdType) {
    case 'AADHAAR':
      return /^[0-9]{12}$/.test(val) ? null : { ovdFormat: 'Aadhaar must be 12 numeric digits (e.g. 999988887777)' };
    case 'PASSPORT':
      return /^[A-Z][0-9]{7}$/.test(val) ? null : { ovdFormat: 'Indian Passport must be 1 letter + 7 digits (e.g. A1234567)' };
    case 'VOTER_ID':
      return /^[A-Z]{3}[0-9]{7}$/.test(val) ? null : { ovdFormat: 'Voter ID (EPIC) must be 3 letters + 7 digits (e.g. ABC1234567)' };
    case 'DRIVING_LICENCE':
      return /^[A-Z0-9-]{8,20}$/.test(val) ? null : { ovdFormat: 'Driving Licence must be 8–20 alphanumeric characters' };
    default:
      return val.length >= 4 && val.length <= 30 ? null : { ovdFormat: 'Document number must be 4–30 characters' };
  }
}

@Component({
  selector: 'app-onboarding-tracker',
  standalone: true,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    MatIconModule,
    MatProgressSpinnerModule,
    StatusChipComponent,
    MoneyComponent,
    MaskedAccountPipe,
  ],
  template: `
    <div class="onboarding-center-wrap cb-page-enter" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
      <!-- 1. Centered Welcome / KYC Required Modal (EMAIL_VERIFIED before clicking Continue to KYC) -->
      @if (customerStatus() === 'EMAIL_VERIFIED' && modalStep() === 'intro') {
        <section class="cb-card onboarding-modal onboarding-modal--compact">
          <div class="onboarding-modal__icon-wrap onboarding-modal__icon-wrap--primary">
            <mat-icon aria-hidden="true">verified_user</mat-icon>
          </div>
          <p class="cb-eyebrow">Onboarding Required</p>
          <h1 id="onboarding-title" class="onboarding-modal__title">Complete Your KYC to Activate Banking</h1>
          <p class="onboarding-modal__body">
            Your email is verified. Under Reserve Bank of India (RBI) KYC norms, we must verify your identity
            and tax details before opening your Savings account and unlocking transfers.
          </p>

          <ul class="kyc-checklist" aria-label="Required Indian KYC items">
            <li><mat-icon aria-hidden="true">check_circle</mat-icon><span>Personal details &amp; current Indian residential address</span></li>
            <li><mat-icon aria-hidden="true">check_circle</mat-icon><span>PAN Card or Form 60 declaration (Income Tax Rule 114B)</span></li>
            <li><mat-icon aria-hidden="true">check_circle</mat-icon><span>One Officially Valid Document (Aadhaar, Passport, Voter ID, or Driving Licence)</span></li>
          </ul>

          <p class="cb-hint" style="margin-bottom: 18px;">
            Note: KYC verification is simulated locally in CoreBank. Uploaded documents are stored securely in CoreBank's database.
          </p>

          @if (errorBanner()) {
            <div class="cb-banner cb-banner--error" role="alert" style="margin-bottom: 14px; text-align: left;">
              <mat-icon aria-hidden="true">error_outline</mat-icon>
              <span>{{ errorBanner() }}</span>
            </div>
          }

          <button
            type="button"
            class="cb-btn cb-btn--primary onboarding-modal__cta"
            (click)="continueToKycForm()">
            <span>Continue to KYC</span>
            <mat-icon aria-hidden="true">arrow_forward</mat-icon>
          </button>
        </section>
      }

      <!-- 2. Professional Indian KYC Form -->
      @if (showKycForm()) {
        <section class="cb-card onboarding-modal onboarding-modal--form">
          <header class="onboarding-form-head">
            <div>
              <p class="cb-eyebrow">Simulated Indian KYC</p>
              <h1 id="onboarding-title" class="onboarding-modal__title">
                {{ customerStatus() === 'KYC_REJECTED' ? 'Resubmit KYC Verification' : 'Customer KYC Verification' }}
              </h1>
              <p class="onboarding-modal__sub">
                Fields marked <span class="required-indicator">*</span> are mandatory. Driving Licence is optional and only required if chosen as your OVD.
              </p>
            </div>
            <app-status-chip [status]="customerStatus()" />
          </header>

          @if (customerStatus() === 'KYC_REJECTED') {
            <div class="cb-banner cb-banner--error" role="alert">
              <mat-icon aria-hidden="true">gpp_bad</mat-icon>
              <div>
                <strong>Previous KYC Submission Rejected</strong>
                <p>{{ kycStatus()?.latestSubmission?.rejectionReason || 'Please verify your details and resubmit a clear document.' }}</p>
              </div>
            </div>
          }

          @if (errorBanner()) {
            <div class="cb-banner cb-banner--error" role="alert" aria-live="assertive">
              <mat-icon aria-hidden="true">error_outline</mat-icon>
              <span>{{ errorBanner() }}</span>
            </div>
          }

          <form [formGroup]="kycForm" (ngSubmit)="submitKyc()" class="kyc-form" novalidate>
            <!-- Section A: Personal Details -->
            <fieldset class="kyc-section">
              <legend class="kyc-section__legend">1. Personal &amp; Employment Details</legend>
              <div class="kyc-grid">
                <div class="cb-field">
                  <label class="cb-label" for="kyc-fullname">Full Legal Name</label>
                  <input id="kyc-fullname" type="text" class="cb-input" [value]="profile()?.fullName || ''" disabled />
                </div>

                <div class="cb-field">
                  <label class="cb-label" for="kyc-father">Father's / Spouse's Name <span class="required-indicator">*</span></label>
                  <input
                    id="kyc-father"
                    type="text"
                    class="cb-input"
                    [class.cb-input--invalid]="kycForm.controls.fatherOrSpouseName.touched && kycForm.controls.fatherOrSpouseName.invalid"
                    formControlName="fatherOrSpouseName"
                    placeholder="e.g. Rajesh Mehta" />
                  @if (kycForm.controls.fatherOrSpouseName.touched && kycForm.controls.fatherOrSpouseName.invalid) {
                    <span class="cb-error-text">Father's or spouse's name is required</span>
                  }
                </div>

                <div class="cb-field">
                  <label class="cb-label" for="kyc-nationality">Nationality <span class="required-indicator">*</span></label>
                  <input
                    id="kyc-nationality"
                    type="text"
                    class="cb-input"
                    formControlName="nationality" />
                  @if (kycForm.controls.nationality.touched && kycForm.controls.nationality.invalid) {
                    <span class="cb-error-text">Nationality is required</span>
                  }
                </div>

                <div class="cb-field">
                  <label class="cb-label" for="kyc-occupation">Occupation <span class="required-indicator">*</span></label>
                  <select
                    id="kyc-occupation"
                    class="cb-select"
                    [class.cb-input--invalid]="kycForm.controls.occupation.touched && kycForm.controls.occupation.invalid"
                    formControlName="occupation">
                    <option value="">Select occupation</option>
                    <option value="Salaried">Salaried</option>
                    <option value="Self-Employed">Self-Employed</option>
                    <option value="Business Owner">Business Owner</option>
                    <option value="Professional">Professional</option>
                    <option value="Student">Student</option>
                    <option value="Homemaker">Homemaker</option>
                    <option value="Retired">Retired</option>
                  </select>
                  @if (kycForm.controls.occupation.touched && kycForm.controls.occupation.invalid) {
                    <span class="cb-error-text">Occupation is required</span>
                  }
                </div>

                <div class="cb-field">
                  <label class="cb-label" for="kyc-income">Annual Income Band <span class="required-indicator">*</span></label>
                  <select
                    id="kyc-income"
                    class="cb-select"
                    [class.cb-input--invalid]="kycForm.controls.incomeBand.touched && kycForm.controls.incomeBand.invalid"
                    formControlName="incomeBand">
                    <option value="">Select annual income</option>
                    <option value="UNDER_5L">Under ₹5 Lakhs</option>
                    <option value="5L_10L">₹5 Lakhs – ₹10 Lakhs</option>
                    <option value="10L_25L">₹10 Lakhs – ₹25 Lakhs</option>
                    <option value="25L_PLUS">₹25 Lakhs+</option>
                  </select>
                  @if (kycForm.controls.incomeBand.touched && kycForm.controls.incomeBand.invalid) {
                    <span class="cb-error-text">Select an annual income band</span>
                  }
                </div>
              </div>
            </fieldset>

            <!-- Section B: Residential Address -->
            <fieldset class="kyc-section">
              <legend class="kyc-section__legend">2. Current Residential Address</legend>
              <div class="cb-field">
                <label class="cb-label" for="kyc-addr">Address Line (Flat, Building, Street) <span class="required-indicator">*</span></label>
                <input
                  id="kyc-addr"
                  type="text"
                  class="cb-input"
                  [class.cb-input--invalid]="kycForm.controls.addressLine.touched && kycForm.controls.addressLine.invalid"
                  formControlName="addressLine"
                  placeholder="Flat 402, MG Road, Indiranagar" />
                @if (kycForm.controls.addressLine.touched && kycForm.controls.addressLine.invalid) {
                  <span class="cb-error-text">Street address is required (max 220 characters)</span>
                }
              </div>

              <div class="kyc-grid kyc-grid--3">
                <div class="cb-field">
                  <label class="cb-label" for="kyc-city">City <span class="required-indicator">*</span></label>
                  <input
                    id="kyc-city"
                    type="text"
                    class="cb-input"
                    [class.cb-input--invalid]="kycForm.controls.city.touched && kycForm.controls.city.invalid"
                    formControlName="city"
                    placeholder="Bengaluru" />
                  @if (kycForm.controls.city.touched && kycForm.controls.city.invalid) {
                    <span class="cb-error-text">City is required</span>
                  }
                </div>

                <div class="cb-field">
                  <label class="cb-label" for="kyc-state">State / UT <span class="required-indicator">*</span></label>
                  <select
                    id="kyc-state"
                    class="cb-select"
                    [class.cb-input--invalid]="kycForm.controls.state.touched && kycForm.controls.state.invalid"
                    formControlName="state">
                    <option value="">Select state</option>
                    @for (st of indianStates; track st) {
                      <option [value]="st">{{ st }}</option>
                    }
                  </select>
                  @if (kycForm.controls.state.touched && kycForm.controls.state.invalid) {
                    <span class="cb-error-text">State is required</span>
                  }
                </div>

                <div class="cb-field">
                  <label class="cb-label" for="kyc-pin">PIN Code <span class="required-indicator">*</span></label>
                  <input
                    id="kyc-pin"
                    type="text"
                    inputmode="numeric"
                    maxlength="6"
                    class="cb-input cb-mono"
                    [class.cb-input--invalid]="kycForm.controls.postalCode.touched && kycForm.controls.postalCode.invalid"
                    formControlName="postalCode"
                    placeholder="560001" />
                  @if (kycForm.controls.postalCode.touched && kycForm.controls.postalCode.invalid) {
                    <span class="cb-error-text">Enter a valid 6-digit PIN code</span>
                  }
                </div>
              </div>
            </fieldset>

            <!-- Section C: Tax Compliance (PAN or Form 60) -->
            <fieldset class="kyc-section">
              <legend class="kyc-section__legend">3. Tax Identification (PAN or Form 60) <span class="required-indicator">*</span></legend>
              <p class="cb-hint">Mandatory under Income Tax Rule 114B for opening a bank account in India.</p>

              <div class="pan-toggle" role="radiogroup" aria-label="PAN availability">
                <label class="pan-radio">
                  <input type="radio" formControlName="hasPan" [value]="true" />
                  <span>I have a PAN Card</span>
                </label>
                <label class="pan-radio">
                  <input type="radio" formControlName="hasPan" [value]="false" />
                  <span>I do not have a PAN (Submit Form 60)</span>
                </label>
              </div>

              @if (kycForm.controls.hasPan.value) {
                <div class="cb-field">
                  <label class="cb-label" for="kyc-pan">PAN Number <span class="required-indicator">*</span></label>
                  <input
                    id="kyc-pan"
                    type="text"
                    maxlength="10"
                    class="cb-input cb-mono"
                    style="text-transform: uppercase;"
                    [class.cb-input--invalid]="kycForm.controls.panNumber.touched && kycForm.controls.panNumber.invalid"
                    formControlName="panNumber"
                    placeholder="ABCDE1234F" />
                  <span class="cb-hint">10-character alphanumeric PAN (5 letters, 4 digits, 1 letter).</span>
                  @if (kycForm.controls.panNumber.touched && kycForm.controls.panNumber.invalid) {
                    <span class="cb-error-text">Enter a valid 10-character PAN (e.g. ABCDE1234F)</span>
                  }
                </div>
              } @else {
                <label class="form60-box">
                  <input type="checkbox" formControlName="form60Declared" />
                  <span>
                    <strong>Form 60 Declaration <span class="required-indicator">*</span>:</strong>
                    I hereby declare under Rule 114B of the Income-tax Rules, 1962 that I do not possess a Permanent Account Number (PAN).
                  </span>
                </label>
                @if (kycForm.controls.form60Declared.touched && kycForm.controls.form60Declared.invalid) {
                  <span class="cb-error-text">You must accept the Form 60 declaration when PAN is not provided</span>
                }
              }
            </fieldset>

            <!-- Section D: Officially Valid Document (OVD) + Upload -->
            <fieldset class="kyc-section">
              <legend class="kyc-section__legend">4. Officially Valid Document (OVD) &amp; Upload</legend>
              <p class="cb-hint">Select any one RBI-approved OVD for identity and address proof.</p>

              <div class="kyc-grid">
                <div class="cb-field">
                  <label class="cb-label" for="kyc-ovd-type">OVD Document Type <span class="required-indicator">*</span></label>
                  <select id="kyc-ovd-type" class="cb-select" formControlName="ovdType">
                    <option value="AADHAAR">Aadhaar Card (12-digit)</option>
                    <option value="PASSPORT">Indian Passport</option>
                    <option value="VOTER_ID">Voter ID (EPIC)</option>
                    <option value="DRIVING_LICENCE">Driving Licence (Optional OVD)</option>
                  </select>
                </div>

                <div class="cb-field">
                  <label class="cb-label" for="kyc-ovd-num">OVD Document Number <span class="required-indicator">*</span></label>
                  <input
                    id="kyc-ovd-num"
                    type="text"
                    class="cb-input cb-mono"
                    [class.cb-input--invalid]="kycForm.controls.ovdNumber.touched && kycForm.controls.ovdNumber.invalid"
                    formControlName="ovdNumber"
                    [placeholder]="ovdPlaceholder()" />
                  @if (kycForm.controls.ovdNumber.touched && kycForm.controls.ovdNumber.hasError('required')) {
                    <span class="cb-error-text">Document number is required</span>
                  } @else if (kycForm.controls.ovdNumber.touched && kycForm.controls.ovdNumber.hasError('ovdFormat')) {
                    <span class="cb-error-text">{{ kycForm.controls.ovdNumber.getError('ovdFormat') }}</span>
                  }
                </div>
              </div>

              <div class="cb-field">
                <label class="cb-label" for="kyc-file">Upload Supporting Document (PNG, JPG, or PDF · max 1 MB) <span class="required-indicator">*</span></label>
                <div class="file-drop" [class.file-drop--error]="fileTouched() && (!selectedFile() || !!fileError())">
                  <input
                    id="kyc-file"
                    type="file"
                    accept=".png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf"
                    (change)="onFileSelected($event)" />
                  @if (selectedFile()) {
                    <span class="cb-hint">Selected: <strong>{{ selectedFile()!.name }}</strong> ({{ (selectedFile()!.size / 1024).toFixed(1) }} KB)</span>
                  } @else {
                    <span class="cb-hint">Upload a clear scan or photo of your selected OVD (max 1 MB).</span>
                  }
                </div>
                @if (fileError()) {
                  <span class="cb-error-text" role="alert">{{ fileError() }}</span>
                } @else if (fileTouched() && !selectedFile()) {
                  <span class="cb-error-text" role="alert">Please upload your supporting KYC document</span>
                }
              </div>
            </fieldset>

            <div class="onboarding-actions">
              <button type="submit" class="cb-btn cb-btn--primary" [disabled]="busy()">
                @if (busy()) {
                  <mat-spinner diameter="16" />
                  <span>Submitting KYC…</span>
                } @else {
                  <span>Submit KYC for Review</span>
                }
              </button>
            </div>
          </form>
        </section>
      }

      <!-- 3. Confirmation: KYC Awaiting Review -->
      @if (customerStatus() === 'KYC_PENDING') {
        <section class="cb-card onboarding-modal onboarding-modal--compact">
          <div class="onboarding-modal__icon-wrap onboarding-modal__icon-wrap--warn">
            <mat-icon aria-hidden="true">hourglass_top</mat-icon>
          </div>
          <p class="cb-eyebrow">KYC Submitted</p>
          <h1 id="onboarding-title" class="onboarding-modal__title">Your KYC Is Awaiting Review</h1>
          <p class="onboarding-modal__body">
            Thank you for submitting your Indian KYC details. An administrator will review your documents shortly.
            Once approved, you will receive an email notification and your Savings account will be opened automatically.
          </p>

          @if (kycStatus()?.latestSubmission; as sub) {
            <div class="receipt-grid" style="margin-bottom: 18px;">
              <div class="receipt-row">
                <span class="receipt-label">OVD Document</span>
                <span class="receipt-value">{{ sub.ovdType || sub.documentType }} · <code>{{ sub.ovdNumberMasked || sub.maskedDocumentNumber }}</code></span>
              </div>
              <div class="receipt-row">
                <span class="receipt-label">Tax Status</span>
                <span class="receipt-value">
                  @if (sub.panMasked) {
                    PAN <code>{{ sub.panMasked }}</code>
                  } @else if (sub.form60Declared) {
                    Form 60 Declared
                  } @else {
                    Submitted
                  }
                </span>
              </div>
              @if (sub.documentFileName) {
                <div class="receipt-row">
                  <span class="receipt-label">Uploaded File</span>
                  <span class="receipt-value">{{ sub.documentFileName }}</span>
                </div>
              }
              <div class="receipt-row">
                <span class="receipt-label">Submitted At</span>
                <span class="receipt-value">{{ sub.submittedAt | date:'medium' }}</span>
              </div>
            </div>
          }

          <button type="button" class="cb-btn cb-btn--secondary onboarding-modal__cta" (click)="refreshStatus(true)" [disabled]="busy()">
            <mat-icon aria-hidden="true">refresh</mat-icon>
            <span>Check KYC Status</span>
          </button>
        </section>
      }

      <!-- 4. KYC Rejected Notice with Resubmission Option -->
      @if (customerStatus() === 'KYC_REJECTED' && modalStep() !== 'form') {
        <section class="cb-card onboarding-modal onboarding-modal--compact">
          <div class="onboarding-modal__icon-wrap onboarding-modal__icon-wrap--error">
            <mat-icon aria-hidden="true">gpp_bad</mat-icon>
          </div>
          <p class="cb-eyebrow">Action Required</p>
          <h1 id="onboarding-title" class="onboarding-modal__title">KYC Verification Rejected</h1>
          <p class="onboarding-modal__body">
            Your KYC submission could not be approved. Please review the reason below and resubmit updated details.
          </p>

          <div class="cb-banner cb-banner--error" role="alert" style="margin-bottom: 18px; text-align: left;">
            <mat-icon aria-hidden="true">info</mat-icon>
            <div>
              <strong>Rejection Reason</strong>
              <p>{{ kycStatus()?.latestSubmission?.rejectionReason || 'Please verify your document details and upload a clear copy.' }}</p>
            </div>
          </div>

          <button type="button" class="cb-btn cb-btn--primary onboarding-modal__cta" (click)="startResubmission()">
            <mat-icon aria-hidden="true">upload_file</mat-icon>
            <span>Resubmit KYC</span>
          </button>
        </section>
      }

      <!-- 5. Centered Post-Approval Success Modal -->
      @if (isKycApproved() && !onboardingAcknowledged()) {
        <section class="cb-card onboarding-modal onboarding-modal--compact">
          <div class="onboarding-modal__icon-wrap onboarding-modal__icon-wrap--success">
            <mat-icon aria-hidden="true">verified</mat-icon>
          </div>
          <p class="cb-eyebrow">Verification Complete</p>
          <h1 id="onboarding-title" class="onboarding-modal__title">KYC Approved! Welcome to CoreBank</h1>
          <p class="onboarding-modal__body">
            Your KYC verification is approved and your primary Savings account has been opened automatically.
          </p>

          @if (primarySavingsAccount(); as acc) {
            <div class="savings-highlight">
              <div>
                <span class="cb-eyebrow">Primary Savings Account</span>
                <div class="cb-mono savings-highlight__num">{{ acc.accountNumber | maskedAccount:true }}</div>
              </div>
              <div class="savings-highlight__right">
                <app-status-chip [status]="acc.status" />
                <app-money [amount]="acc.balance" size="large" />
              </div>
            </div>
          }

          @if (errorBanner()) {
            <div class="cb-banner cb-banner--error" role="alert" style="margin-bottom: 14px; text-align: left;">
              <mat-icon aria-hidden="true">error_outline</mat-icon>
              <span>{{ errorBanner() }}</span>
            </div>
          }

          <button
            type="button"
            class="cb-btn cb-btn--primary onboarding-modal__cta"
            [disabled]="busy()"
            (click)="acknowledgeAndContinue()">
            @if (busy()) {
              <mat-spinner diameter="16" />
              <span>Opening Dashboard…</span>
            } @else {
              <span>Continue to Dashboard</span>
              <mat-icon aria-hidden="true">arrow_forward</mat-icon>
            }
          </button>
        </section>
      }
    </div>
  `,
  styles: [`
    .onboarding-center-wrap {
      width: 100%;
      min-height: calc(100vh - 110px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: var(--cb-space-md) 0;
    }
    .onboarding-modal {
      width: 100%;
      background: var(--cb-surface-solid);
      box-shadow: var(--cb-shadow-3);
      &--compact { max-width: 540px; text-align: center; padding: var(--cb-space-xl); }
      &--form { max-width: 780px; padding: var(--cb-space-xl); }
      &__icon-wrap {
        width: 56px; height: 56px; border-radius: var(--cb-radius-full);
        display: inline-flex; align-items: center; justify-content: center;
        margin: 0 auto var(--cb-space-md);
        mat-icon { font-size: 28px; width: 28px; height: 28px; }
        &--primary { background: var(--cb-primary-tint); color: var(--cb-primary); }
        &--warn { background: var(--cb-status-pending-bg); color: var(--cb-status-pending); }
        &--error { background: var(--cb-error-bg); color: var(--cb-error); }
        &--success { background: var(--cb-success-bg); color: var(--cb-success); }
      }
      &__title {
        font-family: var(--cb-font-display);
        font-size: 26px; font-weight: 500; color: var(--cb-ink); margin: 4px 0 10px;
      }
      &__body { font-size: 14.5px; color: var(--cb-ink-secondary); line-height: 1.55; margin-bottom: 18px; }
      &__sub { font-size: 13.5px; color: var(--cb-ink-secondary); margin-top: 4px; }
      &__cta { width: 100%; justify-content: center; }
    }
    .onboarding-form-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap;
      padding-bottom: var(--cb-space-md); margin-bottom: var(--cb-space-md); border-bottom: 1px solid var(--cb-border);
    }
    .kyc-checklist {
      list-style: none; padding: 0; margin: 0 0 16px; text-align: left;
      display: flex; flex-direction: column; gap: 10px;
      background: var(--cb-surface-tint); padding: 14px 16px; border-radius: var(--cb-radius-sm); border: 1px solid var(--cb-border);
      li { display: flex; align-items: center; gap: 10px; font-size: 13.5px; color: var(--cb-ink); }
      mat-icon { font-size: 18px; width: 18px; height: 18px; color: var(--cb-success); flex-shrink: 0; }
    }
    .kyc-form { display: flex; flex-direction: column; gap: var(--cb-space-lg); }
    .kyc-section {
      border: 1px solid var(--cb-border); border-radius: var(--cb-radius-md);
      background: rgba(234, 239, 248, 0.32);
      padding: var(--cb-space-md); margin: 0; display: flex; flex-direction: column; gap: var(--cb-space-md);
      &__legend { font-weight: 600; font-size: 15px; color: var(--cb-ink); padding: 0 6px; }
    }
    .kyc-grid {
      display: grid; grid-template-columns: 1fr 1fr; gap: var(--cb-space-md);
      &--3 { grid-template-columns: 1fr 1fr 1fr; }
      @media (max-width: 680px) { grid-template-columns: 1fr; &--3 { grid-template-columns: 1fr; } }
    }
    .pan-toggle { display: flex; flex-wrap: wrap; gap: 16px; }
    .pan-radio { display: inline-flex; align-items: center; gap: 8px; font-size: 13.5px; font-weight: 500; cursor: pointer; }
    .form60-box {
      display: flex; align-items: flex-start; gap: 10px; padding: 12px;
      background: var(--cb-surface-tint); border: 1px solid var(--cb-border); border-radius: var(--cb-radius-sm);
      font-size: 13px; line-height: 1.45; cursor: pointer;
    }
    .file-drop {
      padding: 12px; border: 1px dashed var(--cb-border-strong); border-radius: var(--cb-radius-sm);
      background: var(--cb-surface-tint); display: flex; flex-direction: column; gap: 6px;
      &--error { border-color: var(--cb-error); }
    }
    .onboarding-actions { display: flex; justify-content: flex-end; gap: 10px; }
    .savings-highlight {
      display: flex; justify-content: space-between; align-items: center; gap: 12px; text-align: left;
      padding: 14px 16px; border-radius: var(--cb-radius-sm);
      background: var(--cb-surface-tint); border: 1px solid var(--cb-border); margin-bottom: 18px;
      &__num { font-size: 15px; font-weight: 600; margin-top: 2px; }
      &__right { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OnboardingTrackerComponent implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly customersService = inject(CustomersService);
  private readonly kycService = inject(KycService);
  private readonly notification = inject(NotificationService);
  private readonly router = inject(Router);

  readonly profile = input<CustomerProfile | null>(null);
  readonly accounts = input<Account[]>([]);
  readonly mpinSet = input<boolean | null>(null);
  readonly updated = output<void>();

  readonly indianStates = INDIAN_STATES;
  readonly kycStatus = signal<KycStatusResponse | null>(null);
  readonly modalStep = signal<'intro' | 'form'>('intro');
  readonly busy = signal(false);
  readonly errorBanner = signal<string | null>(null);
  readonly selectedFile = signal<File | null>(null);
  readonly fileError = signal<string | null>(null);
  readonly fileTouched = signal(false);

  readonly customerStatus = computed(
    () => (this.kycStatus()?.customerStatus || this.profile()?.status || 'EMAIL_VERIFIED').toUpperCase()
  );

  readonly isKycApproved = computed(() => {
    const s = this.customerStatus();
    return s === 'KYC_APPROVED' || s === 'ACTIVE';
  });

  readonly onboardingAcknowledged = computed(
    () => this.profile()?.onboardingAcknowledged === true
  );

  readonly showKycForm = computed(() => {
    const s = this.customerStatus();
    if (s === 'PROFILE_COMPLETE') return true;
    if (s === 'EMAIL_VERIFIED' && this.modalStep() === 'form') return true;
    if (s === 'KYC_REJECTED' && this.modalStep() === 'form') return true;
    return false;
  });

  readonly primarySavingsAccount = computed(() => {
    const list = this.accounts();
    return list.find(a => a.type === 'SAVINGS' && a.status !== 'CLOSED') ?? list[0] ?? null;
  });

  readonly kycForm = this.fb.group({
    fatherOrSpouseName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    nationality: ['Indian', [Validators.required, Validators.maxLength(60)]],
    occupation: ['', [Validators.required]],
    incomeBand: ['', [Validators.required]],
    addressLine: ['', [Validators.required, Validators.maxLength(220)]],
    city: ['', [Validators.required, Validators.maxLength(100)]],
    state: ['', [Validators.required]],
    postalCode: ['', [Validators.required, Validators.pattern(PIN_REGEX)]],
    hasPan: [true],
    panNumber: ['', [Validators.required, Validators.pattern(PAN_REGEX)]],
    form60Declared: [false],
    ovdType: ['AADHAAR' as KycDocumentType, [Validators.required]],
    ovdNumber: ['', [Validators.required, ovdNumberValidator]],
  });

  readonly ovdPlaceholder = computed(() => {
    switch (this.kycForm.controls.ovdType.value) {
      case 'AADHAAR': return '12-digit Aadhaar (e.g. 999988887777)';
      case 'PASSPORT': return 'e.g. A1234567';
      case 'VOTER_ID': return 'e.g. ABC1234567';
      case 'DRIVING_LICENCE': return 'e.g. MH1220200012345';
      default: return 'Enter document number';
    }
  });

  ngOnInit(): void {
    this.syncPanValidators(this.kycForm.controls.hasPan.value);
    this.kycForm.controls.hasPan.valueChanges.subscribe(hasPan => {
      this.syncPanValidators(hasPan);
    });
    this.kycForm.controls.ovdType.valueChanges.subscribe(() => {
      this.kycForm.controls.ovdNumber.updateValueAndValidity({ emitEvent: false });
    });

    this.prefillFromProfile();
    this.refreshStatus(false);
  }

  private prefillFromProfile(): void {
    const p = this.profile();
    if (!p) return;
    if (p.fatherOrSpouseName) this.kycForm.controls.fatherOrSpouseName.setValue(p.fatherOrSpouseName);
    if (p.nationality) this.kycForm.controls.nationality.setValue(p.nationality);
    if (p.occupation) this.kycForm.controls.occupation.setValue(p.occupation);
    if (p.incomeBand) this.kycForm.controls.incomeBand.setValue(p.incomeBand);
    if (p.address) this.kycForm.controls.addressLine.setValue(p.address);
    if (p.city) this.kycForm.controls.city.setValue(p.city);
    if (p.state) this.kycForm.controls.state.setValue(p.state);
    if (p.postalCode) this.kycForm.controls.postalCode.setValue(p.postalCode);
  }

  private syncPanValidators(hasPan: boolean): void {
    const panCtrl = this.kycForm.controls.panNumber;
    const f60Ctrl = this.kycForm.controls.form60Declared;
    if (hasPan) {
      panCtrl.setValidators([Validators.required, Validators.pattern(PAN_REGEX)]);
      f60Ctrl.clearValidators();
    } else {
      panCtrl.clearValidators();
      f60Ctrl.setValidators([Validators.requiredTrue]);
    }
    panCtrl.updateValueAndValidity({ emitEvent: false });
    f60Ctrl.updateValueAndValidity({ emitEvent: false });
  }

  continueToKycForm(): void {
    this.errorBanner.set(null);
    this.modalStep.set('form');
  }

  startResubmission(): void {
    this.errorBanner.set(null);
    this.prefillFromProfile();
    this.modalStep.set('form');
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
    this.fileTouched.set(true);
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

  submitKyc(): void {
    this.fileTouched.set(true);
    if (this.kycForm.controls.hasPan.value) {
      const upperPan = this.kycForm.controls.panNumber.value.trim().toUpperCase();
      this.kycForm.controls.panNumber.setValue(upperPan, { emitEvent: false });
    }
    this.kycForm.controls.ovdNumber.updateValueAndValidity({ emitEvent: false });

    if (this.kycForm.invalid || !this.selectedFile() || this.fileError() || this.busy()) {
      this.kycForm.markAllAsTouched();
      return;
    }

    this.busy.set(true);
    this.errorBanner.set(null);
    const v = this.kycForm.getRawValue();
    const combinedAddress = `${v.addressLine.trim()}, ${v.city.trim()}, ${v.state} - ${v.postalCode.trim()}`.slice(0, 300);
    const cleanOvdNumber = v.ovdNumber.trim().toUpperCase();

    this.customersService
      .completeProfile({
        address: combinedAddress,
        occupation: v.occupation.trim(),
        incomeBand: v.incomeBand,
      })
      .pipe(
        switchMap(() =>
          this.kycService.submitKyc(v.ovdType, cleanOvdNumber, this.selectedFile(), {
            hasPan: v.hasPan,
            panNumber: v.hasPan ? v.panNumber.trim().toUpperCase() : undefined,
            form60Declared: !v.hasPan && v.form60Declared,
            ovdType: v.ovdType,
            ovdNumber: cleanOvdNumber,
            fatherOrSpouseName: v.fatherOrSpouseName.trim(),
            nationality: v.nationality.trim(),
            addressLine: v.addressLine.trim(),
            city: v.city.trim(),
            state: v.state,
            postalCode: v.postalCode.trim(),
            occupation: v.occupation.trim(),
            incomeBand: v.incomeBand,
            requireDocument: true,
          })
        )
      )
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.modalStep.set('intro');
          this.notification.success('KYC submitted successfully and is awaiting review.');
          this.refreshStatus(true);
        },
        error: (err: ApiError) => {
          this.busy.set(false);
          if (err?.fieldErrors?.length) {
            this.errorBanner.set(err.fieldErrors.map(f => f.message).join(' '));
          } else {
            this.errorBanner.set(err?.message || 'Unable to submit KYC.');
          }
        },
      });
  }

  acknowledgeAndContinue(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.errorBanner.set(null);
    this.customersService.acknowledgeOnboarding().subscribe({
      next: () => {
        this.busy.set(false);
        this.updated.emit();
        this.router.navigateByUrl('/app/dashboard');
      },
      error: (err: ApiError) => {
        this.busy.set(false);
        this.errorBanner.set(err?.message || 'Unable to continue to dashboard right now.');
      },
    });
  }
}
