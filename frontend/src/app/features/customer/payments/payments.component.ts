import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  computed,
  OnInit,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { MoneyComponent } from '../../../shared/components/money/money.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { MaskedAccountPipe } from '../../../shared/pipes/masked-account.pipe';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import {
  AccountsService,
  PaymentsService,
  Account,
  PaymentResult,
} from '../../../core/api';
import { IdempotencyService } from '../../../core/services/idempotency.service';
import { NotificationService } from '../../../core/services/notification.service';
import { validateLuhn } from '../../../shared/utils/luhn.validator';
import {
  validatePaymentAmount,
  parseToPaise,
} from '../../../shared/utils/money.utils';

export type PaymentTab = 'DEPOSIT' | 'WITHDRAW' | 'TRANSFER';

@Component({
  selector: 'app-customer-payments',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatDialogModule,
    MatProgressSpinnerModule,
    PageHeaderComponent,
    MoneyComponent,
    EmptyStateComponent,
    LoadingSkeletonComponent,
    MaskedAccountPipe,
    MoneyPipe,
  ],
  template: `
    <div class="payments-page">
      <app-page-header
        eyebrow="Customer Portal"
        title="Payments & Transfers"
        subtitle="Deposit liquidity, withdraw funds, and execute account transfers" />

      @if (loadingAccounts()) {
        <div class="skeleton-wrap" aria-label="Loading accounts">
          <app-loading-skeleton type="card" [rows]="2" />
        </div>
      } @else if (activeAccounts().length === 0) {
        <app-empty-state
          icon="account_balance"
          title="No Active Accounts Available"
          description="You do not have any active bank accounts eligible for deposits, withdrawals, or transfers."
          actionLabel="View Accounts"
          [routerLink]="['/app/accounts']" />
      } @else if (successResult()) {
        <!-- Success Receipt View -->
        <section
          class="success-card"
          role="status"
          aria-live="polite"
          aria-label="Payment successful receipt">
          <div class="success-card__badge" aria-hidden="true">
            <mat-icon>check_circle</mat-icon>
          </div>
          <h2 class="success-card__title">Transaction Completed</h2>
          <p class="success-card__subtitle">
            Your {{ activeTabLabel().toLowerCase() }} has been verified and posted to the ledger.
          </p>

          <div class="receipt-grid">
            <div class="receipt-row">
              <span class="receipt-label">Reference</span>
              <span class="receipt-value cb-tabular">
                <code>{{ successResult()!.reference }}</code>
              </span>
            </div>

            <div class="receipt-row">
              <span class="receipt-label">Amount</span>
              <span class="receipt-value receipt-value--highlight">
                <app-money [amount]="successResult()!.amount" size="large" />
              </span>
            </div>

            <div class="receipt-row">
              <span class="receipt-label">Updated Balance</span>
              <span class="receipt-value">
                <app-money [amount]="successResult()!.balanceAfter" />
              </span>
            </div>

            <div class="receipt-row">
              <span class="receipt-label">Timestamp</span>
              <span class="receipt-value cb-tabular">
                {{ successResult()!.createdAt | date:'medium' }}
              </span>
            </div>
          </div>

          <div class="success-card__actions">
            <button
              mat-flat-button
              color="primary"
              (click)="resetFormForAnother()"
              class="receipt-btn">
              <mat-icon>add</mat-icon>
              <span>Make Another</span>
            </button>

            <a
              mat-stroked-button
              routerLink="/app/history"
              class="receipt-btn">
              <mat-icon>history</mat-icon>
              <span>View History</span>
            </a>
          </div>
        </section>
      } @else {
        <!-- Main Payment Card & Form -->
        <div class="payment-card">
          <!-- Segmented Tab Navigation -->
          <nav
            class="tab-nav"
            role="tablist"
            aria-label="Payment transaction types">
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="activeTab() === 'DEPOSIT'"
              [class.tab-btn--active]="activeTab() === 'DEPOSIT'"
              class="tab-btn"
              (click)="switchTab('DEPOSIT')">
              <mat-icon>south_west</mat-icon>
              <span>Deposit</span>
            </button>

            <button
              type="button"
              role="tab"
              [attr.aria-selected]="activeTab() === 'WITHDRAW'"
              [class.tab-btn--active]="activeTab() === 'WITHDRAW'"
              class="tab-btn"
              (click)="switchTab('WITHDRAW')">
              <mat-icon>north_east</mat-icon>
              <span>Withdraw</span>
            </button>

            <button
              type="button"
              role="tab"
              [attr.aria-selected]="activeTab() === 'TRANSFER'"
              [class.tab-btn--active]="activeTab() === 'TRANSFER'"
              class="tab-btn"
              (click)="switchTab('TRANSFER')">
              <mat-icon>swap_horiz</mat-icon>
              <span>Transfer</span>
            </button>
          </nav>

          <!-- Error Alert Banner -->
          @if (errorMessage()) {
            <div
              class="status-banner status-banner--error"
              role="alert"
              aria-live="assertive">
              <mat-icon class="status-banner__icon">error_outline</mat-icon>
              <div class="status-banner__content">
                <strong>Transaction Failed</strong>
                <p>{{ errorMessage() }}</p>
                @if (canRetry()) {
                  <button
                    mat-stroked-button
                    type="button"
                    class="retry-btn"
                    (click)="submitPayment(true)">
                    <mat-icon>refresh</mat-icon>
                    <span>Try Again</span>
                  </button>
                }
              </div>
            </div>
          }

          <form [formGroup]="form" (ngSubmit)="onFormSubmit()" novalidate>
            <!-- Source Account Selector -->
            <div class="form-group">
              <label for="sourceAccount" class="form-label">
                Source Account <span class="required-indicator" aria-hidden="true">*</span>
              </label>
              <select
                id="sourceAccount"
                formControlName="sourceAccountId"
                class="form-select cb-tabular"
                aria-describedby="sourceAccountHelp">
                @for (acc of activeAccounts(); track acc.id) {
                  <option [value]="acc.id">
                    {{ acc.type }} · {{ acc.accountNumber | maskedAccount:true }} — Balance: {{ acc.balance | money }}
                  </option>
                }
              </select>
              <span id="sourceAccountHelp" class="form-hint">
                Only active bank accounts are eligible for debit or credit operations.
              </span>
            </div>

            <!-- Destination Account (Transfer Tab Only) -->
            @if (activeTab() === 'TRANSFER') {
              <div class="form-group">
                <label for="destinationAccount" class="form-label">
                  Destination Account Number (12 Digits) <span class="required-indicator" aria-hidden="true">*</span>
                </label>
                <input
                  id="destinationAccount"
                  type="text"
                  inputmode="numeric"
                  formControlName="toAccountNumber"
                  class="form-input cb-tabular"
                  placeholder="e.g. 100000000023"
                  maxlength="12"
                  autocomplete="off"
                  [class.form-input--invalid]="form.controls.toAccountNumber.touched && form.controls.toAccountNumber.invalid"
                  aria-describedby="destAccountError" />

                @if (form.controls.toAccountNumber.touched && form.controls.toAccountNumber.errors) {
                  <span id="destAccountError" class="field-error" role="alert">
                    @if (form.controls.toAccountNumber.errors['required']) {
                      Destination account number is required.
                    } @else if (form.controls.toAccountNumber.errors['pattern']) {
                      Must be exactly 12 numeric digits.
                    } @else if (form.controls.toAccountNumber.errors['luhn']) {
                      Invalid account checksum. Please check the 12-digit number.
                    } @else if (form.controls.toAccountNumber.errors['sameAccount']) {
                      Destination account cannot be identical to source account.
                    }
                  </span>
                }
                <span class="form-hint">
                  Beneficiary details are verified directly on the CoreBank ledger.
                </span>
              </div>
            }

            <!-- Amount Input -->
            <div class="form-group">
              <label for="amountInput" class="form-label">
                Amount (INR) <span class="required-indicator" aria-hidden="true">*</span>
              </label>
              <div class="input-prefix-wrap">
                <span class="currency-symbol" aria-hidden="true">₹</span>
                <input
                  id="amountInput"
                  type="text"
                  inputmode="decimal"
                  formControlName="amount"
                  class="form-input form-input--currency cb-tabular"
                  placeholder="0.00"
                  autocomplete="off"
                  [class.form-input--invalid]="form.controls.amount.touched && form.controls.amount.invalid"
                  aria-describedby="amountHelp amountError" />
              </div>

              @if (form.controls.amount.touched && form.controls.amount.errors) {
                <span id="amountError" class="field-error" role="alert">
                  {{ form.controls.amount.errors['amountMessage'] || 'Please enter a valid amount' }}
                </span>
              }

              <span id="amountHelp" class="form-hint cb-tabular">
                Maximum allowed per transaction: ₹2,00,000.00. Use up to 2 decimal places.
              </span>
            </div>

            <!-- Description Input (Optional) -->
            <div class="form-group">
              <label for="descriptionInput" class="form-label">
                Description / Memo <span class="optional-tag">(Optional)</span>
              </label>
              <input
                id="descriptionInput"
                type="text"
                formControlName="description"
                class="form-input"
                placeholder="e.g. Utility bill payment or savings allocation"
                maxlength="200"
                aria-describedby="descCounter" />
              <div class="input-footer">
                <span class="form-hint">Recorded in double-entry statement journal.</span>
                <span id="descCounter" class="char-counter cb-tabular">
                  {{ form.controls.description.value.length }}/200
                </span>
              </div>
            </div>

            <!-- Submit Button & Action Bar -->
            <div class="action-bar">
              <button
                mat-flat-button
                color="primary"
                type="submit"
                class="submit-btn"
                [disabled]="form.invalid || submitting()">
                @if (submitting()) {
                  <span class="btn-content">
                    <mat-spinner diameter="18" aria-label="Processing transaction..." />
                    <span>Processing…</span>
                  </span>
                } @else {
                  <span class="btn-content">
                    <span>Continue to Confirm</span>
                    <mat-icon>arrow_forward</mat-icon>
                  </span>
                }
              </button>
            </div>
          </form>
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
    }

    .payments-page {
      max-width: 680px;
    }

    .skeleton-wrap {
      margin-top: var(--cb-space-md);
    }

    .payment-card {
      background: var(--cb-surface);
      border: 1px solid var(--cb-border);
      border-radius: var(--cb-radius-lg);
      padding: var(--cb-space-xl);
      box-shadow: var(--cb-shadow-1);
      margin-top: var(--cb-space-md);
    }

    .tab-nav {
      display: flex;
      background: var(--cb-surface-tint);
      border: 1px solid var(--cb-border);
      border-radius: var(--cb-radius-pill);
      padding: 4px;
      margin-bottom: var(--cb-space-xl);
      gap: 4px;
    }

    .tab-btn {
      flex: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 8px 14px;
      border-radius: var(--cb-radius-pill);
      border: none;
      background: transparent;
      color: var(--cb-ink-secondary);
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      transition: all var(--cb-transition);

      mat-icon {
        font-size: 18px;
        width: 18px;
        height: 18px;
      }

      &:hover:not(.tab-btn--active) {
        color: var(--cb-ink);
        background: rgba(40, 37, 59, 0.04);
      }

      &--active {
        background: var(--cb-surface);
        color: var(--cb-primary);
        box-shadow: 0 1px 3px rgba(40, 37, 59, 0.08);
        font-weight: 600;
      }
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-bottom: var(--cb-space-lg);
    }

    .form-label {
      font-size: 13px;
      font-weight: 500;
      color: var(--cb-ink);
    }

    .required-indicator {
      color: var(--cb-error);
    }

    .optional-tag {
      font-size: 12px;
      font-weight: 400;
      color: var(--cb-slate);
    }

    .form-input,
    .form-select {
      width: 100%;
      height: 44px;
      padding: 0 14px;
      font-size: 14px;
      color: var(--cb-ink);
      background: var(--cb-surface);
      border: 1px solid var(--cb-border);
      border-radius: var(--cb-radius-md);
      transition: border-color var(--cb-transition), box-shadow var(--cb-transition);

      &:focus {
        border-color: var(--cb-primary);
        outline: none;
        box-shadow: 0 0 0 2px rgba(82, 102, 235, 0.15);
      }

      &--invalid {
        border-color: var(--cb-error);
      }
    }

    .input-prefix-wrap {
      position: relative;
      display: flex;
      align-items: center;
    }

    .currency-symbol {
      position: absolute;
      left: 14px;
      font-size: 16px;
      font-weight: 500;
      color: var(--cb-slate);
      pointer-events: none;
    }

    .form-input--currency {
      padding-left: 32px;
      font-size: 16px;
      font-weight: 500;
    }

    .form-hint {
      font-size: 12px;
      color: var(--cb-ink-secondary);
      line-height: 1.4;
    }

    .field-error {
      font-size: 12px;
      font-weight: 500;
      color: var(--cb-error);
    }

    .input-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: var(--cb-space-xs);
    }

    .char-counter {
      font-size: 11px;
      color: var(--cb-slate);
    }

    .action-bar {
      margin-top: var(--cb-space-xl);
      padding-top: var(--cb-space-md);
      border-top: 1px solid var(--cb-border);
      display: flex;
      justify-content: flex-end;
    }

    .submit-btn {
      height: 44px;
      padding: 0 24px;
      border-radius: var(--cb-radius-pill);
      font-size: 14px;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .btn-content {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .retry-btn {
      margin-top: var(--cb-space-sm);
      height: 32px;
      font-size: 12px;
      gap: 4px;

      mat-icon {
        font-size: 16px;
        width: 16px;
        height: 16px;
      }
    }

    @media (max-width: 600px) {
      .tab-nav {
        flex-direction: column;
        border-radius: var(--cb-radius-md);
      }

      .tab-btn {
        width: 100%;
        border-radius: var(--cb-radius-sm);
      }

      .payment-card {
        padding: var(--cb-space-md);
      }

      .submit-btn {
        width: 100%;
      }

      .receipt-btn {
        width: 100%;
      }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerPaymentsComponent implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly accountsService = inject(AccountsService);
  private readonly paymentsService = inject(PaymentsService);
  private readonly idempotencyService = inject(IdempotencyService);
  private readonly notificationService = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly route = inject(ActivatedRoute);

  readonly loadingAccounts = signal<boolean>(true);
  readonly accounts = signal<Account[]>([]);
  readonly activeAccounts = computed(() =>
    this.accounts().filter(a => a.status === 'ACTIVE')
  );

  readonly activeTab = signal<PaymentTab>('TRANSFER');
  readonly submitting = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly canRetry = signal<boolean>(false);
  readonly successResult = signal<PaymentResult | null>(null);

  // One idempotency key per logical form attempt, retained across network retries
  readonly currentIdempotencyKey = signal<string>(this.idempotencyService.getKey());

  readonly form = this.fb.group({
    sourceAccountId: this.fb.control<number>(0, [Validators.required]),
    toAccountNumber: this.fb.control<string>(''),
    amount: this.fb.control<string>('', [Validators.required]),
    description: this.fb.control<string>('', [Validators.maxLength(200)]),
  });

  readonly activeTabLabel = computed(() => {
    switch (this.activeTab()) {
      case 'DEPOSIT':
        return 'Deposit';
      case 'WITHDRAW':
        return 'Withdrawal';
      case 'TRANSFER':
        return 'Transfer';
    }
  });

  ngOnInit(): void {
    this.setupTabFromRoute();
    this.setupCustomValidators();
    this.loadAccounts();
  }

  private setupTabFromRoute(): void {
    const actionParam = this.route.snapshot.queryParamMap.get('action');
    if (actionParam) {
      const upper = actionParam.toUpperCase();
      if (upper === 'DEPOSIT') this.activeTab.set('DEPOSIT');
      else if (upper === 'WITHDRAW') this.activeTab.set('WITHDRAW');
      else if (upper === 'TRANSFER') this.activeTab.set('TRANSFER');
    }
  }

  private setupCustomValidators(): void {
    // Amount validator
    this.form.controls.amount.addValidators((control) => {
      const res = validatePaymentAmount(control.value);
      return res.valid ? null : { amountMessage: res.error };
    });

    // Destination account number validator for Transfer
    this.form.controls.toAccountNumber.addValidators((control) => {
      if (this.activeTab() !== 'TRANSFER') return null;
      const val = control.value?.trim();
      if (!val) return { required: true };
      if (!/^\d{12}$/.test(val)) return { pattern: true };

      // Destination must differ from selected source account
      const sourceAcc = this.accounts().find(
        (a) => a.id === Number(this.form.controls.sourceAccountId.value)
      );
      if (sourceAcc && sourceAcc.accountNumber === val) {
        return { sameAccount: true };
      }

      if (!validateLuhn(val)) return { luhn: true };

      return null;
    });

    // Revalidate destination when source account changes
    this.form.controls.sourceAccountId.valueChanges.subscribe(() => {
      if (this.activeTab() === 'TRANSFER') {
        this.form.controls.toAccountNumber.updateValueAndValidity();
      }
    });
  }

  loadAccounts(): void {
    this.loadingAccounts.set(true);
    this.accountsService.getAccounts().subscribe({
      next: (accounts) => {
        this.accounts.set(accounts);
        const active = accounts.filter((a) => a.status === 'ACTIVE');
        if (active.length > 0) {
          // If queryParam has accountId or first active account
          const requestedAccId = Number(
            this.route.snapshot.queryParamMap.get('accountId')
          );
          const defaultAcc =
            active.find((a) => a.id === requestedAccId) ?? active[0];
          this.form.controls.sourceAccountId.setValue(defaultAcc.id);
        }
        this.loadingAccounts.set(false);
      },
      error: (err) => {
        this.errorMessage.set(
          err.error?.message || err.message || 'Unable to load eligible accounts.'
        );
        this.loadingAccounts.set(false);
      },
    });
  }

  switchTab(tab: PaymentTab): void {
    this.activeTab.set(tab);
    this.errorMessage.set(null);
    this.canRetry.set(false);
    this.form.controls.toAccountNumber.updateValueAndValidity();
  }

  onFormSubmit(): void {
    if (this.form.invalid || this.submitting()) {
      return;
    }

    const sourceAcc = this.accounts().find(
      (a) => a.id === Number(this.form.controls.sourceAccountId.value)
    );
    if (!sourceAcc) {
      this.errorMessage.set('Please select an active source account.');
      return;
    }

    const amountValidation = validatePaymentAmount(
      this.form.controls.amount.value
    );
    if (!amountValidation.valid || amountValidation.amountNumber === undefined) {
      this.errorMessage.set(amountValidation.error || 'Invalid amount.');
      return;
    }

    // Build confirmation summary message
    let summary = '';
    const type = this.activeTab();
    const maskedSource =
      '••••' + sourceAcc.accountNumber.slice(-4);
    const formattedAmount = `₹${amountValidation.amountNumber.toFixed(2)}`;

    if (type === 'DEPOSIT') {
      summary = `Deposit ${formattedAmount} to ${sourceAcc.type} account ending in ${sourceAcc.accountNumber.slice(-4)}?`;
    } else if (type === 'WITHDRAW') {
      summary = `Withdraw ${formattedAmount} from ${sourceAcc.type} account ending in ${sourceAcc.accountNumber.slice(-4)}?`;
    } else {
      const dest = this.form.controls.toAccountNumber.value.trim();
      const maskedDest = '••••' + dest.slice(-4);
      summary = `Transfer ${formattedAmount} from account ending in ${sourceAcc.accountNumber.slice(-4)} to recipient account ending in ${maskedDest}?`;
    }

    // Open confirmation dialog
    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      width: '420px',
      data: {
        title: `Confirm ${this.activeTabLabel()}`,
        message: summary,
        confirmLabel: 'Confirm & Submit',
        cancelLabel: 'Cancel',
      },
    });

    dialogRef.afterClosed().subscribe((confirmed: boolean | undefined) => {
      if (confirmed) {
        this.submitPayment(false);
      }
    });
  }

  submitPayment(isRetry: boolean): void {
    // Double-submit prevention
    if (this.submitting()) {
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);

    const key = this.currentIdempotencyKey();
    const sourceId = Number(this.form.controls.sourceAccountId.value);
    const amountVal = Number(this.form.controls.amount.value);
    const desc = this.form.controls.description.value.trim() || undefined;

    const type = this.activeTab();

    if (type === 'DEPOSIT') {
      this.paymentsService
        .deposit(sourceId, { amount: amountVal, description: desc }, key)
        .subscribe({
          next: (res) => this.handleSuccess(res),
          error: (err) => this.handleError(err),
        });
    } else if (type === 'WITHDRAW') {
      this.paymentsService
        .withdraw(sourceId, { amount: amountVal, description: desc }, key)
        .subscribe({
          next: (res) => this.handleSuccess(res),
          error: (err) => this.handleError(err),
        });
    } else {
      const toAcc = this.form.controls.toAccountNumber.value.trim();
      this.paymentsService
        .transfer(
          {
            fromAccountId: sourceId,
            toAccountNumber: toAcc,
            amount: amountVal,
            description: desc,
          },
          key
        )
        .subscribe({
          next: (res) => this.handleSuccess(res),
          error: (err) => this.handleError(err),
        });
    }
  }

  handleSuccess(result: PaymentResult): void {
    this.submitting.set(false);
    this.errorMessage.set(null);
    this.canRetry.set(false);
    this.successResult.set(result);

    // Invalidate and refresh accounts state so balances update
    this.accountsService.getAccounts().subscribe();

    this.notificationService.success(
      `${this.activeTabLabel()} completed successfully (Ref: ${result.reference})`
    );
  }

  handleError(err: {
    status?: number;
    error?: { code?: string; message?: string };
    message?: string;
  }): void {
    this.submitting.set(false);
    const status = err.status;
    const code = err.error?.code;
    const backendMsg = err.error?.message;

    if (status === 422) {
      this.canRetry.set(false);
      this.currentIdempotencyKey.set(this.idempotencyService.renew());
      if (code === 'INSUFFICIENT_FUNDS' || backendMsg?.includes('insufficient')) {
        this.errorMessage.set(
          'Insufficient balance in the selected account to complete this transaction.'
        );
      } else if (code === 'ACCOUNT_NOT_ACTIVE' || backendMsg?.includes('frozen')) {
        this.errorMessage.set(
          'The selected account is frozen. Transactions are restricted.'
        );
      } else if (code === 'ACCOUNT_CLOSED' || backendMsg?.includes('closed')) {
        this.errorMessage.set(
          'The selected account is closed. No transactions are permitted.'
        );
      } else if (code === 'SAME_ACCOUNT_TRANSFER' || backendMsg?.includes('same')) {
        this.errorMessage.set(
          'Destination account cannot be the same as the source account.'
        );
      } else {
        this.errorMessage.set(
          backendMsg || 'Transaction rejected due to policy or limit violation.'
        );
      }
    } else if (status === 409) {
      // 409 Conflict: key retained for retry
      this.canRetry.set(true);
      this.errorMessage.set(
        'Transaction conflict encountered. Please try again.'
      );
    } else if (status === 503) {
      // 503 Service Unavailable: key retained for retry
      this.canRetry.set(true);
      this.errorMessage.set(
        'The banking service is temporarily unavailable. Please try again.'
      );
    } else if (status === 0 || err.message?.includes('timeout') || err.message?.includes('Network')) {
      // Network timeout / connection lost: key retained
      this.canRetry.set(true);
      this.errorMessage.set(
        'Status unknown, check your history before retrying.'
      );
    } else {
      this.canRetry.set(true);
      this.errorMessage.set(
        backendMsg || err.message || 'Transaction could not be processed. Please try again.'
      );
    }
  }

  resetFormForAnother(): void {
    this.successResult.set(null);
    this.errorMessage.set(null);
    this.canRetry.set(false);
    // Renew idempotency key for fresh transaction attempt
    this.currentIdempotencyKey.set(this.idempotencyService.renew());
    this.form.patchValue({
      amount: '',
      description: '',
      toAccountNumber: '',
    });
    this.form.markAsPristine();
    this.form.markAsUntouched();
  }
}
