import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  computed,
  OnInit,
} from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { MoneyComponent } from '../../../shared/components/money/money.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { StepperComponent, StepItem } from '../../../shared/components/stepper/stepper.component';
import { MpinInputComponent } from '../../../shared/components/mpin-input/mpin-input.component';
import { MaskedAccountPipe } from '../../../shared/pipes/masked-account.pipe';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import {
  AccountsService,
  PaymentsService,
  BeneficiariesService,
  CustomersService,
  SecurityService,
  NotificationsApiService,
  Account,
  Beneficiary,
  VerifyRecipientResponse,
  TransferResponse,
  PrepareBeneficiaryTransferResponse,
} from '../../../core/api';
import { IdempotencyService } from '../../../core/services/idempotency.service';
import { NotificationService, ApiError } from '../../../core';
import { validateLuhn } from '../../../shared/utils/luhn.validator';
import { validatePaymentAmount, parseToPaise } from '../../../shared/utils/money.utils';

export type TransferResultState = 'NONE' | 'PROCESSING' | 'SUCCESS' | 'REJECTED' | 'FAILED' | 'UNKNOWN';

@Component({
  selector: 'app-customer-payments',
  standalone: true,
  imports: [
    CommonModule,
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    MatIconModule,
    MatProgressSpinnerModule,
    PageHeaderComponent,
    MoneyComponent,
    EmptyStateComponent,
    LoadingSkeletonComponent,
    StepperComponent,
    MpinInputComponent,
    MaskedAccountPipe,
    MoneyPipe,
  ],
  template: `
    <div class="payments-page cb-page-enter">
      <app-page-header
        eyebrow="Transfers"
        title="Send Money"
        subtitle="Verify recipient identity, review transfer limits, and authorize with your 6-digit MPIN" />

      @if (loading()) {
        <app-loading-skeleton type="card" [rows]="2" />
      } @else if (!isKycApproved()) {
        <div class="cb-banner cb-banner--warning" role="alert">
          <mat-icon aria-hidden="true">lock</mat-icon>
          <div>
            <strong>Transfers Locked Until KYC Approval</strong>
            <p>Complete your onboarding and simulated KYC verification before initiating transfers.</p>
            <a routerLink="/app/dashboard" class="cb-btn cb-btn--primary cb-btn--sm" style="margin-top: 10px;">
              Go to Onboarding Tracker
            </a>
          </div>
        </div>
      } @else if (mpinSet() === false) {
        <div class="cb-banner cb-banner--warning" role="alert">
          <mat-icon aria-hidden="true">pin</mat-icon>
          <div>
            <strong>Transaction MPIN Required</strong>
            <p>Set your 6-digit transaction MPIN before sending money.</p>
            <a routerLink="/app/security" class="cb-btn cb-btn--primary cb-btn--sm" style="margin-top: 10px;">
              Set 6-Digit MPIN
            </a>
          </div>
        </div>
      } @else if (activeAccounts().length === 0) {
        <app-empty-state
          icon="account_balance"
          title="No Active Accounts Available"
          description="You need an active Savings or Current account to initiate a transfer."
          actionLabel="View Accounts"
          [routerLink]="['/app/accounts']" />
      } @else {
        <div class="transfer-shell">
          <app-stepper [steps]="steps" [activeIndex]="stepIndex()" class="no-print" />

          <!-- STEP 0: Recipient Verification -->
          @if (stepIndex() === 0) {
            <section class="cb-card step-card cb-page-enter" aria-label="Step 1: Verify recipient">
              <h2 class="step-card__title">Choose or Verify Recipient</h2>
              <p class="cb-hint">Enter a 12-digit CoreBank account number or select a saved beneficiary.</p>

              @if (beneficiaries().length > 0) {
                <div class="saved-bens">
                  <span class="cb-eyebrow">Saved Beneficiaries</span>
                  <div class="saved-bens__grid">
                    @for (b of beneficiaries(); track b.id) {
                      <button
                        type="button"
                        class="ben-pill"
                        [disabled]="verifying()"
                        (click)="selectBeneficiary(b)">
                        <strong>{{ b.nickname }}</strong>
                        <span class="cb-mono">{{ b.maskedAccountNumber }}</span>
                      </button>
                    }
                  </div>
                </div>
              }

              <form [formGroup]="recipientForm" (ngSubmit)="verifyRecipient()" class="step-form" novalidate>
                <div class="cb-field">
                  <label class="cb-label" for="dest-acc">Recipient Account Number (12 Digits) <span class="required-indicator">*</span></label>
                  <div class="verify-row">
                    <input
                      id="dest-acc"
                      type="text"
                      inputmode="numeric"
                      maxlength="12"
                      class="cb-input cb-mono"
                      [class.cb-input--invalid]="recipientForm.controls.toAccountNumber.touched && recipientForm.controls.toAccountNumber.invalid"
                      formControlName="toAccountNumber"
                      placeholder="100000000024" />
                    <button
                      type="submit"
                      class="cb-btn cb-btn--primary"
                      [disabled]="verifying()">
                      @if (verifying()) {
                        <mat-spinner diameter="16" />
                        <span>Verifying…</span>
                      } @else {
                        <span>Verify Recipient</span>
                      }
                    </button>
                  </div>
                  @if (recipientForm.controls.toAccountNumber.touched && recipientForm.controls.toAccountNumber.errors) {
                    <span class="cb-error-text">
                      {{ recipientForm.controls.toAccountNumber.hasError('luhn')
                        ? 'Invalid 12-digit account check digit.'
                        : 'Enter a valid 12-digit account number.' }}
                    </span>
                  }
                </div>
              </form>

              @if (verifyError()) {
                <div class="cb-banner cb-banner--error" role="alert" aria-live="assertive">
                  <mat-icon aria-hidden="true">person_off</mat-icon>
                  <div>
                    <strong>{{ verifyRateLimited() ? 'Too Many Verification Attempts' : 'Recipient Unavailable' }}</strong>
                    <p>{{ verifyError() }}</p>
                  </div>
                </div>
              }

              @if (verifiedRecipient(); as rec) {
                <div class="verified-box" role="status" aria-live="polite">
                  <div class="verified-box__head">
                    <div class="verified-box__badge">
                      <mat-icon aria-hidden="true">verified_user</mat-icon>
                      <div>
                        <span class="cb-eyebrow">Verified Recipient</span>
                        <h3 class="verified-box__name">{{ rec.registeredName }}</h3>
                        <span class="cb-mono cb-hint">{{ rec.maskedAccountNumber }}</span>
                      </div>
                    </div>
                    <span class="token-chip">Verified · 5 min window</span>
                  </div>

                  <div class="save-ben-row">
                    @if (!showSaveBen()) {
                      <button type="button" class="cb-btn cb-btn--ghost cb-btn--sm" (click)="showSaveBen.set(true)">
                        <mat-icon aria-hidden="true">bookmark_add</mat-icon>
                        <span>Save as beneficiary</span>
                      </button>
                    } @else {
                      <div class="save-ben-form">
                        <input
                          type="text"
                          class="cb-input"
                          [value]="benNickname()"
                          (input)="benNickname.set($any($event.target).value)"
                          placeholder="Nickname (e.g. Mom, Rent)"
                          maxlength="60"
                          aria-label="Beneficiary nickname" />
                        <button type="button" class="cb-btn cb-btn--secondary cb-btn--sm" [disabled]="savingBen()" (click)="saveVerifiedBeneficiary()">
                          {{ savingBen() ? 'Saving…' : 'Save' }}
                        </button>
                      </div>
                    }
                  </div>

                  <div class="step-actions">
                    <button type="button" class="cb-btn cb-btn--primary" (click)="goToAmount()">
                      <span>Continue to Amount</span>
                      <mat-icon aria-hidden="true">arrow_forward</mat-icon>
                    </button>
                  </div>
                </div>
              }
            </section>
          }

          <!-- STEP 1: Amount & Source Account -->
          @if (stepIndex() === 1) {
            <section class="cb-card step-card cb-page-enter" aria-label="Step 2: Amount and source account">
              <div class="recipient-summary-pill">
                <mat-icon aria-hidden="true">verified_user</mat-icon>
                <span>Sending to <strong>{{ verifiedRecipient()?.registeredName }}</strong> ({{ verifiedRecipient()?.maskedAccountNumber }})</span>
              </div>

              <form [formGroup]="amountForm" (ngSubmit)="goToReview()" class="step-form" novalidate>
                <div class="cb-field">
                  <label class="cb-label" for="from-acc">From Account <span class="required-indicator">*</span></label>
                  <select id="from-acc" class="cb-select" formControlName="fromAccountId">
                    @for (acc of activeAccounts(); track acc.id) {
                      <option [value]="acc.id">
                        {{ acc.type }} ({{ acc.accountNumber | maskedAccount:false }}) — {{ acc.balance | money }}
                      </option>
                    }
                  </select>
                </div>

                <div class="cb-field">
                  <label class="cb-label" for="tx-amount">Amount (INR) <span class="required-indicator">*</span></label>
                  <div class="amount-input-wrap">
                    <span class="amount-prefix">₹</span>
                    <input
                      id="tx-amount"
                      type="text"
                      inputmode="decimal"
                      class="cb-input cb-tabular amount-input"
                      [class.cb-input--invalid]="amountForm.controls.amount.touched && !!amountError()"
                      formControlName="amount"
                      placeholder="0.00" />
                  </div>
                  @if (amountForm.controls.amount.touched && amountError()) {
                    <span class="cb-error-text">{{ amountError() }}</span>
                  } @else {
                    <span class="cb-hint">
                      Per-transaction max: ₹2,00,000.00 · Daily transfer limit: ₹1,00,000.00 · Available: {{ selectedSourceAccount().balance | money }}
                    </span>
                  }
                </div>

                <div class="cb-field">
                  <label class="cb-label" for="tx-desc">Description / Memo (Optional)</label>
                  <input
                    id="tx-desc"
                    type="text"
                    class="cb-input"
                    formControlName="description"
                    maxlength="200"
                    placeholder="e.g. Monthly rent share" />
                </div>

                <div class="step-actions step-actions--split">
                  <button type="button" class="cb-btn cb-btn--secondary" (click)="stepIndex.set(0)">
                    <mat-icon aria-hidden="true">arrow_back</mat-icon>
                    <span>Change Recipient</span>
                  </button>
                  <button type="submit" class="cb-btn cb-btn--primary">
                    <span>Review Transfer</span>
                    <mat-icon aria-hidden="true">arrow_forward</mat-icon>
                  </button>
                </div>
              </form>
            </section>
          }

          <!-- STEP 2: Review -->
          @if (stepIndex() === 2) {
            <section class="cb-card step-card cb-page-enter" aria-label="Step 3: Review transfer">
              <h2 class="step-card__title">Review Transfer Details</h2>
              <p class="cb-hint">Confirm every detail before entering your 6-digit transaction MPIN.</p>

              <div class="receipt-grid" style="margin: 16px 0;">
                <div class="receipt-row">
                  <span class="receipt-label">From Account</span>
                  <span class="receipt-value">
                    {{ selectedSourceAccount().type }} ({{ selectedSourceAccount().accountNumber | maskedAccount:false }})
                  </span>
                </div>
                <div class="receipt-row">
                  <span class="receipt-label">Recipient</span>
                  <span class="receipt-value">
                    <strong>{{ verifiedRecipient()?.registeredName }}</strong>
                    ({{ verifiedRecipient()?.maskedAccountNumber }})
                  </span>
                </div>
                <div class="receipt-row">
                  <span class="receipt-label">Amount</span>
                  <span class="receipt-value cb-tabular" style="font-size: 18px; font-weight: 600; color: var(--cb-primary);">
                    <app-money [amount]="parsedAmount()" size="large" />
                  </span>
                </div>
                <div class="receipt-row">
                  <span class="receipt-label">Memo</span>
                  <span class="receipt-value">{{ amountForm.controls.description.value.trim() || '—' }}</span>
                </div>
                <div class="receipt-row">
                  <span class="receipt-label">Estimated Balance After</span>
                  <span class="receipt-value cb-tabular">
                    {{ ((selectedSourceAccount().balance || 0) - parsedAmount()) | money }}
                  </span>
                </div>
              </div>

              <div class="step-actions step-actions--split">
                <button type="button" class="cb-btn cb-btn--secondary" (click)="stepIndex.set(1)">
                  <mat-icon aria-hidden="true">arrow_back</mat-icon>
                  <span>Edit Amount</span>
                </button>
                <button type="button" class="cb-btn cb-btn--primary" (click)="enterMpinStep()">
                  <span>Proceed to MPIN</span>
                  <mat-icon aria-hidden="true">lock</mat-icon>
                </button>
              </div>
            </section>
          }

          <!-- STEP 3: MPIN Entry -->
          @if (stepIndex() === 3) {
            <section class="cb-card step-card cb-page-enter" aria-label="Step 4: Enter MPIN">
              <h2 class="step-card__title">Authorize with MPIN</h2>
              <p class="cb-hint">
                Sending <strong>{{ parsedAmount() | money }}</strong> to
                <strong>{{ verifiedRecipient()?.registeredName }}</strong> ({{ verifiedRecipient()?.maskedAccountNumber }}).
              </p>

              <form [formGroup]="mpinForm" (ngSubmit)="submitTransfer()" class="step-form" novalidate style="margin-top: 16px;">
                <app-mpin-input
                  inputId="transfer-mpin"
                  label="Enter 6-Digit Transaction MPIN"
                  hint="5 consecutive failed attempts lock MPIN transfers for 30 minutes."
                  formControlName="mpin"
                  [error]="mpinFieldError()" />

                <div class="step-actions step-actions--split">
                  <button type="button" class="cb-btn cb-btn--secondary" [disabled]="submitting()" (click)="stepIndex.set(2)">
                    <mat-icon aria-hidden="true">arrow_back</mat-icon>
                    <span>Back to Review</span>
                  </button>
                  <button type="submit" class="cb-btn cb-btn--primary" [disabled]="submitting()">
                    <mat-icon aria-hidden="true">send</mat-icon>
                    <span>Confirm &amp; Send</span>
                  </button>
                </div>
              </form>
            </section>
          }

          <!-- STEP 4: Processing & Result States -->
          @if (stepIndex() === 4) {
            @if (resultState() === 'PROCESSING') {
              <section class="cb-card result-card cb-page-enter" role="status" aria-live="polite">
                <div class="processing-ring" aria-hidden="true">
                  <mat-spinner diameter="42" />
                </div>
                <h2 class="result-card__title">Posting Transfer…</h2>
                <p class="cb-hint">Acquiring ledger locks and verifying idempotency key. Do not refresh.</p>
              </section>
            }

            @if (resultState() === 'SUCCESS' && transferResult(); as res) {
              <section class="cb-card result-card result-card--success cb-page-enter" role="status" aria-live="polite">
                <div class="result-badge result-badge--success" aria-hidden="true">
                  <svg viewBox="0 0 24 24" class="check-svg">
                    <path d="M5 13l4 4L19 7" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                </div>
                <p class="cb-eyebrow">Transfer Completed</p>
                <h2 class="result-card__title">
                  <app-money [amount]="res.amount" size="hero" />
                </h2>
                <p class="result-card__sub">
                  Sent to <strong>{{ verifiedRecipient()?.registeredName }}</strong> ({{ res.toMaskedAccount }})
                </p>

                <div class="receipt-grid" style="max-width: 480px; margin: 16px auto;">
                  <div class="receipt-row">
                    <span class="receipt-label">Transaction Reference</span>
                    <span class="receipt-value"><code>{{ res.reference }}</code></span>
                  </div>
                  <div class="receipt-row">
                    <span class="receipt-label">Recipient</span>
                    <span class="receipt-value">{{ verifiedRecipient()?.registeredName }} ({{ res.toMaskedAccount }})</span>
                  </div>
                  <div class="receipt-row">
                    <span class="receipt-label">Amount</span>
                    <span class="receipt-value cb-tabular">{{ res.amount | money }}</span>
                  </div>
                  <div class="receipt-row">
                    <span class="receipt-label">New Balance</span>
                    <span class="receipt-value cb-tabular">{{ res.balanceAfter | money }}</span>
                  </div>
                  <div class="receipt-row">
                    <span class="receipt-label">Timestamp</span>
                    <span class="receipt-value cb-tabular">{{ res.createdAt | date:'medium' }}</span>
                  </div>
                </div>

                <div class="result-actions no-print">
                  <button type="button" class="cb-btn cb-btn--primary" (click)="printReceipt()">
                    <mat-icon aria-hidden="true">print</mat-icon>
                    <span>Print / Save PDF</span>
                  </button>
                  <button type="button" class="cb-btn cb-btn--secondary" (click)="copyReference(res.reference)">
                    <mat-icon aria-hidden="true">content_copy</mat-icon>
                    <span>Copy Reference</span>
                  </button>
                  <button type="button" class="cb-btn cb-btn--subtle" (click)="resetTransfer()">
                    <span>Send Another</span>
                  </button>
                  <a routerLink="/app/dashboard" class="cb-btn cb-btn--ghost">Dashboard</a>
                </div>
              </section>
            }

            @if (resultState() === 'REJECTED') {
              <section class="cb-card result-card result-card--rejected cb-page-enter" role="alert" aria-live="assertive">
                <div class="result-badge result-badge--warning" aria-hidden="true">
                  <mat-icon>gpp_maybe</mat-icon>
                </div>
                <p class="cb-eyebrow">{{ resultCode() || 'Transfer Declined' }}</p>
                <h2 class="result-card__title">Transfer Not Completed</h2>
                <p class="result-card__sub">{{ resultMessage() }}</p>
                <div class="result-actions">
                  @if (canRetryMpin()) {
                    <button type="button" class="cb-btn cb-btn--primary" (click)="retryMpin()">
                      Re-enter MPIN
                    </button>
                  }
                  <button type="button" class="cb-btn cb-btn--secondary" (click)="stepIndex.set(1)">
                    Adjust Amount
                  </button>
                  <button type="button" class="cb-btn cb-btn--ghost" (click)="resetTransfer()">
                    Start Over
                  </button>
                </div>
              </section>
            }

            @if (resultState() === 'FAILED') {
              <section class="cb-card result-card result-card--failed cb-page-enter" role="alert" aria-live="assertive">
                <div class="result-badge result-badge--error" aria-hidden="true">
                  <mat-icon>error_outline</mat-icon>
                </div>
                <p class="cb-eyebrow">Transfer Failed</p>
                <h2 class="result-card__title">Unable to Process Transfer</h2>
                <p class="result-card__sub">{{ resultMessage() }}</p>
                @if (resultCorrelationId()) {
                  <p class="cb-hint cb-mono">Correlation ID: {{ resultCorrelationId() }}</p>
                }
                <div class="result-actions">
                  <button type="button" class="cb-btn cb-btn--primary" (click)="resetTransfer()">New Transfer</button>
                  <a routerLink="/app/history" class="cb-btn cb-btn--secondary">Check History</a>
                </div>
              </section>
            }

            @if (resultState() === 'UNKNOWN') {
              <section class="cb-card result-card result-card--unknown cb-page-enter" role="alert" aria-live="assertive">
                <div class="result-badge result-badge--warning" aria-hidden="true">
                  <mat-icon>sync_problem</mat-icon>
                </div>
                <p class="cb-eyebrow">Status Unknown</p>
                <h2 class="result-card__title">Check History Before Retrying</h2>
                <p class="result-card__sub">{{ resultMessage() }}</p>
                <p class="cb-hint cb-mono">Retained Idempotency-Key: {{ activeIdempotencyKey() }}</p>
                <div class="result-actions">
                  <a routerLink="/app/history" class="cb-btn cb-btn--primary">Check History</a>
                  <button type="button" class="cb-btn cb-btn--secondary" (click)="retrySameKey()">
                    Retry Safely (Same Key)
                  </button>
                </div>
              </section>
            }
          }
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .transfer-shell { max-width: 720px; display: flex; flex-direction: column; gap: var(--cb-space-lg); }
    .step-card__title { font-family: var(--cb-font-display); font-size: 22px; font-weight: 500; margin-bottom: 4px; }
    .step-form { display: flex; flex-direction: column; gap: var(--cb-space-md); margin-top: var(--cb-space-md); }
    .saved-bens { margin-top: var(--cb-space-md); padding: 14px; background: var(--cb-pale-lilac); border: 1px solid var(--cb-border); border-radius: var(--cb-radius-sm); }
    .saved-bens__grid { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
    .ben-pill {
      display: inline-flex; flex-direction: column; align-items: flex-start; gap: 2px;
      min-height: 44px; padding: 8px 12px; border-radius: var(--cb-radius-sm);
      border: 1px solid var(--cb-border-strong); background: var(--cb-warm-paper); cursor: pointer;
      font-size: 13px; color: var(--cb-ink);
      transition: border-color var(--cb-transition), background-color var(--cb-transition);
      &:hover { border-color: var(--cb-navy); background: var(--cb-mist-blue); }
    }
    .verify-row { display: flex; gap: 8px; flex-wrap: wrap; input { flex: 1 1 220px; } }
    .verified-box {
      margin-top: var(--cb-space-md); padding: var(--cb-space-md);
      background: var(--cb-success-bg); border: 1px solid rgba(29, 138, 104, 0.28); border-radius: var(--cb-radius-sm);
      &__head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
      &__badge { display: flex; align-items: flex-start; gap: 10px; mat-icon { color: var(--cb-success); } }
      &__name { font-family: var(--cb-font-display); font-size: 22px; font-weight: 500; }
    }
    .token-chip { font-size: 11px; font-weight: 600; padding: 4px 10px; border-radius: var(--cb-radius-full); background: var(--cb-warm-paper); color: var(--cb-success); border: 1px solid rgba(29, 138, 104, 0.22); }
    .save-ben-row { margin-top: 12px; }
    .save-ben-form { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; max-width: 360px; input { flex: 1 1 180px; min-width: 0; } }
    .recipient-summary-pill {
      display: flex; align-items: center; gap: 8px; padding: 12px;
      background: var(--cb-success-bg); border-radius: var(--cb-radius-sm); font-size: 13.5px; color: var(--cb-success);
    }
    .amount-input-wrap { display: flex; align-items: center; gap: 8px; }
    .amount-prefix { font-family: var(--cb-font-display); font-size: 24px; color: var(--cb-ink-secondary); }
    .amount-input { font-size: 20px; font-weight: 600; }
    .step-actions { display: flex; gap: 12px; margin-top: var(--cb-space-md); flex-wrap: wrap; }
    .step-actions--split { justify-content: space-between; }
    .result-card { text-align: center; padding: var(--cb-space-xxl) var(--cb-space-xl); display: flex; flex-direction: column; align-items: center; gap: 10px; }
    .result-card__title { font-family: var(--cb-font-display); font-size: 26px; font-weight: 500; }
    .result-card__sub { font-size: 14.5px; color: var(--cb-ink-secondary); max-width: 440px; }
    .result-badge {
      width: 56px; height: 56px; border-radius: var(--cb-radius-full);
      display: flex; align-items: center; justify-content: center; margin-bottom: 4px;
      mat-icon { font-size: 28px; width: 28px; height: 28px; }
      &--success { background: var(--cb-success-bg); color: var(--cb-success); }
      &--warning { background: var(--cb-warning-bg); color: var(--cb-warning); }
      &--error { background: var(--cb-error-bg); color: var(--cb-error); }
    }
    .check-svg { width: 28px; height: 28px; stroke-dasharray: 48; animation: cb-draw-stroke 280ms var(--cb-ease) forwards; }
    .processing-ring { position: relative; padding: 12px; &::after { content: ''; position: absolute; inset: 0; border-radius: 9999px; border: 2px solid var(--cb-primary-tint); animation: cb-pulse-ring 1.2s infinite; } }
    .result-actions { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; margin-top: 10px; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerPaymentsComponent implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly accountsService = inject(AccountsService);
  private readonly paymentsService = inject(PaymentsService);
  private readonly beneficiariesService = inject(BeneficiariesService);
  private readonly customersService = inject(CustomersService);
  private readonly securityService = inject(SecurityService);
  private readonly notificationsApi = inject(NotificationsApiService);
  private readonly idempotencyService = inject(IdempotencyService);
  private readonly notification = inject(NotificationService);

  readonly steps: StepItem[] = [
    { id: 'recipient', label: 'Recipient' },
    { id: 'amount', label: 'Amount' },
    { id: 'review', label: 'Review' },
    { id: 'mpin', label: 'MPIN' },
    { id: 'result', label: 'Result' },
  ];

  readonly loading = signal(true);
  readonly accounts = signal<Account[]>([]);
  readonly beneficiaries = signal<Beneficiary[]>([]);
  readonly kycStatus = signal<string>('');
  readonly mpinSet = signal<boolean | null>(null);
  readonly stepIndex = signal(0);

  readonly verifying = signal(false);
  readonly verifyError = signal<string | null>(null);
  readonly verifyRateLimited = signal(false);
  readonly verifiedRecipient = signal<VerifyRecipientResponse | null>(null);

  readonly showSaveBen = signal(false);
  readonly benNickname = signal('');
  readonly savingBen = signal(false);

  readonly submitting = signal(false);
  readonly activeIdempotencyKey = signal<string | null>(null);
  readonly resultState = signal<TransferResultState>('NONE');
  readonly transferResult = signal<TransferResponse | null>(null);
  readonly resultCode = signal<string>('');
  readonly resultMessage = signal<string>('');
  readonly resultCorrelationId = signal<string>('');

  readonly activeAccounts = computed(() =>
    this.accounts().filter(a => a.status === 'ACTIVE')
  );

  readonly isKycApproved = computed(() => {
    const s = this.kycStatus().toUpperCase();
    return s === 'KYC_APPROVED' || s === 'ACTIVE' || (!s && this.accounts().length > 0);
  });

  readonly recipientForm = this.fb.group({
    toAccountNumber: ['', [Validators.required, Validators.pattern(/^\d{12}$/)]],
  });

  readonly amountForm = this.fb.group({
    fromAccountId: [0, [Validators.required, Validators.min(1)]],
    amount: ['', [Validators.required]],
    description: ['', [Validators.maxLength(200)]],
  });

  readonly mpinForm = this.fb.group({
    mpin: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });

  readonly selectedSourceAccount = computed(() => {
    const id = Number(this.amountForm.controls.fromAccountId.value);
    return this.activeAccounts().find(a => a.id === id) ?? this.activeAccounts()[0] ?? null;
  });

  readonly parsedAmount = computed(() => {
    const val = validatePaymentAmount(this.amountForm.controls.amount.value);
    return val.valid ? (val.amountNumber ?? 0) : 0;
  });

  readonly amountError = computed(() => {
    const raw = this.amountForm.controls.amount.value;
    const check = validatePaymentAmount(raw);
    if (!check.valid) return check.error || 'Invalid amount';
    const acc = this.selectedSourceAccount();
    if (acc) {
      const amtPaise = parseToPaise(raw) ?? 0;
      const balPaise = Math.round(Number(acc.balance) * 100);
      if (amtPaise > balPaise) {
        return 'Amount exceeds available account balance';
      }
    }
    return '';
  });

  readonly mpinFieldError = computed(() => {
    const c = this.mpinForm.controls.mpin;
    return c.touched && c.invalid ? 'Enter your 6-digit numeric MPIN' : '';
  });

  readonly canRetryMpin = computed(
    () => this.resultCode() === 'INVALID_MPIN' || this.resultCode() === 'INVALID_VERIFICATION_TOKEN'
  );

  ngOnInit(): void {
    this.loadPrerequisites();
  }

  private loadPrerequisites(): void {
    this.loading.set(true);
    forkJoin({
      accounts: this.accountsService.getAccounts().pipe(catchError(() => of([] as Account[]))),
      profile: this.customersService.getProfile().pipe(catchError(() => of(null))),
      mpin: this.securityService.getMpinStatus().pipe(catchError(() => of(null))),
      beneficiaries: this.beneficiariesService.list().pipe(catchError(() => of([] as Beneficiary[]))),
    }).subscribe({
      next: ({ accounts, profile, mpin, beneficiaries }) => {
        this.accounts.set(accounts);
        this.kycStatus.set(profile?.status ?? '');
        this.mpinSet.set(mpin ? mpin.mpinSet : null);
        this.beneficiaries.set(beneficiaries);

        const active = accounts.filter(a => a.status === 'ACTIVE');
        const queryFrom = Number(this.route.snapshot.queryParamMap.get('fromAccountId'));
        const defaultAcc = active.find(a => a.id === queryFrom) ?? active[0];
        if (defaultAcc) {
          this.amountForm.controls.fromAccountId.setValue(defaultAcc.id);
        }

        // Check quickSend navigation state or beneficiaryId query param
        const navState = history.state?.['quickSend'] as PrepareBeneficiaryTransferResponse | undefined;
        const benIdParam = Number(this.route.snapshot.queryParamMap.get('beneficiaryId'));
        if (navState?.verificationToken) {
          this.applyPreparedRecipient(navState);
        } else if (benIdParam > 0) {
          this.beneficiariesService.prepareTransfer(benIdParam).subscribe({
            next: prep => this.applyPreparedRecipient(prep),
            error: (err: ApiError) => this.verifyError.set(err?.message || 'Recipient unavailable'),
          });
        }

        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  private applyPreparedRecipient(prep: PrepareBeneficiaryTransferResponse): void {
    this.recipientForm.controls.toAccountNumber.setValue(prep.accountNumber);
    this.verifiedRecipient.set({
      registeredName: prep.registeredName,
      maskedAccountNumber: prep.maskedAccountNumber,
      verificationToken: prep.verificationToken,
    });
    this.stepIndex.set(1);
  }

  selectBeneficiary(ben: Beneficiary): void {
    this.verifyError.set(null);
    this.verifyRateLimited.set(false);
    this.verifying.set(true);
    this.beneficiariesService.prepareTransfer(ben.id).subscribe({
      next: prep => {
        this.verifying.set(false);
        this.applyPreparedRecipient(prep);
      },
      error: (err: ApiError) => {
        this.verifying.set(false);
        this.verifyRateLimited.set(err?.status === 429);
        this.verifyError.set(
          err?.status === 429
            ? 'Too many verification checks. Please wait before trying again.'
            : 'Recipient unavailable'
        );
      },
    });
  }

  verifyRecipient(): void {
    const ctrl = this.recipientForm.controls.toAccountNumber;
    const raw = ctrl.value.trim();
    ctrl.setValue(raw);
    ctrl.markAsTouched();
    if (!/^\d{12}$/.test(raw)) return;
    if (!validateLuhn(raw)) {
      ctrl.setErrors({ luhn: true });
      return;
    }

    this.verifying.set(true);
    this.verifyError.set(null);
    this.verifyRateLimited.set(false);
    this.verifiedRecipient.set(null);

    this.paymentsService.verifyRecipient(raw).subscribe({
      next: res => {
        this.verifying.set(false);
        this.verifiedRecipient.set(res);
      },
      error: (err: ApiError) => {
        this.verifying.set(false);
        if (err?.status === 429) {
          this.verifyRateLimited.set(true);
          this.verifyError.set('Too many verification attempts. Please wait a minute and try again.');
        } else {
          this.verifyError.set('Recipient unavailable');
        }
      },
    });
  }

  saveVerifiedBeneficiary(): void {
    const rec = this.verifiedRecipient();
    const nick = this.benNickname().trim();
    if (!rec || !nick) {
      this.notification.error('Enter a nickname to save this beneficiary.');
      return;
    }
    this.savingBen.set(true);
    this.beneficiariesService.add({ verificationToken: rec.verificationToken, nickname: nick }).subscribe({
      next: created => {
        this.savingBen.set(false);
        this.showSaveBen.set(false);
        this.benNickname.set('');
        this.beneficiaries.update(list => [created, ...list]);
        this.notification.success(`Saved ${created.nickname} to beneficiaries.`);
      },
      error: (err: ApiError) => {
        this.savingBen.set(false);
        this.notification.error(err?.message || 'Unable to save beneficiary.');
      },
    });
  }

  goToAmount(): void {
    if (!this.verifiedRecipient()) return;
    this.stepIndex.set(1);
  }

  goToReview(): void {
    this.amountForm.markAllAsTouched();
    if (this.amountError()) return;
    this.stepIndex.set(2);
  }

  enterMpinStep(): void {
    this.activeIdempotencyKey.set(this.idempotencyService.renew());
    this.mpinForm.reset({ mpin: '' });
    this.stepIndex.set(3);
  }

  submitTransfer(): void {
    this.mpinForm.markAllAsTouched();
    if (this.mpinForm.invalid || this.submitting()) return;

    const key = this.activeIdempotencyKey() ?? this.idempotencyService.getKey();
    this.activeIdempotencyKey.set(key);
    this.executeTransferWithKey(key);
  }

  retrySameKey(): void {
    const key = this.activeIdempotencyKey();
    if (!key || this.submitting()) return;
    this.executeTransferWithKey(key);
  }

  retryMpin(): void {
    this.mpinForm.reset({ mpin: '' });
    this.activeIdempotencyKey.set(this.idempotencyService.renew());
    this.stepIndex.set(3);
  }

  private executeTransferWithKey(key: string): void {
    const rec = this.verifiedRecipient();
    const src = this.selectedSourceAccount();
    const amount = this.parsedAmount();
    if (!rec || !src || amount <= 0) return;

    this.submitting.set(true);
    this.stepIndex.set(4);
    this.resultState.set('PROCESSING');

    this.paymentsService
      .transfer(
        {
          fromAccountId: Number(src.id),
          toAccountNumber: this.recipientForm.controls.toAccountNumber.value.trim(),
          amount,
          description: this.amountForm.controls.description.value.trim() || undefined,
          verificationToken: rec.verificationToken,
          mpin: this.mpinForm.controls.mpin.value,
        },
        key
      )
      .subscribe({
        next: res => {
          this.submitting.set(false);
          this.transferResult.set(res);
          this.resultState.set('SUCCESS');
          this.activeIdempotencyKey.set(null);
          this.notificationsApi.refreshUnreadCount().subscribe({ error: () => { } });
          this.accountsService.getAccounts().subscribe({
            next: accs => this.accounts.set(accs),
            error: () => { },
          });
        },
        error: (err: ApiError) => {
          this.submitting.set(false);
          const status = err?.status ?? 0;
          this.resultCode.set(err?.code ?? '');
          this.resultCorrelationId.set(err?.correlationId ?? '');

          if (status === 0 || status === 503 || status === 504 || status === 409) {
            this.resultState.set('UNKNOWN');
            this.resultMessage.set(
              'The transfer response timed out or is still in flight. Check your transaction history before retrying.'
            );
          } else if (status === 422 || status === 429 || status === 400) {
            this.resultState.set('REJECTED');
            this.resultMessage.set(
              err?.message || 'Transfer was declined due to validation, limits, or MPIN verification.'
            );
            this.activeIdempotencyKey.set(null);
          } else {
            this.resultState.set('FAILED');
            this.resultMessage.set(
              err?.message || 'An unexpected server error prevented completing your transfer.'
            );
            this.activeIdempotencyKey.set(null);
          }
        },
      });
  }

  printReceipt(): void {
    window.print();
  }

  copyReference(ref: string): void {
    navigator.clipboard?.writeText(ref).then(() => {
      this.notification.success('Transaction reference copied.');
    });
  }

  resetTransfer(): void {
    this.verifiedRecipient.set(null);
    this.verifyError.set(null);
    this.verifyRateLimited.set(false);
    this.transferResult.set(null);
    this.resultState.set('NONE');
    this.activeIdempotencyKey.set(null);
    this.recipientForm.reset({ toAccountNumber: '' });
    this.amountForm.patchValue({ amount: '', description: '' });
    this.mpinForm.reset({ mpin: '' });
    this.stepIndex.set(0);
  }
}
