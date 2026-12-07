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
import { ActivatedRoute } from '@angular/router';
import { FormsModule, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip.component';
import { MoneyComponent } from '../../../shared/components/money/money.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { AdminService } from '../../../core/api/admin.service';
import {
  AdminAccountItem,
  BranchPaymentMethod,
  BranchTransactionResponse,
} from '../../../core/api/admin.models';
import { IdempotencyService, NotificationService, ApiError } from '../../../core';
import { parseToPaise } from '../../../shared/utils/money.utils';

@Component({
  selector: 'app-admin-branch-operations',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    DatePipe,
    MatIconModule,
    MatDialogModule,
    MatProgressSpinnerModule,
    PageHeaderComponent,
    StatusChipComponent,
    MoneyComponent,
    MoneyPipe,
  ],
  template: `
    <app-page-header
      eyebrow="Teller &amp; Counter Desk"
      title="Branch Operations"
      subtitle="Execute counter deposits and withdrawals on active customer accounts with receipt tracking" />

    <div class="branch-wrap cb-page-enter cb-stagger">
      <!-- 1. Account Lookup Card -->
      <section class="cb-card branch-card" aria-label="Select Customer Account">
        <div class="branch-card__head">
          <div>
            <h2 class="branch-card__title">1. Select Active Customer Account</h2>
            <p class="cb-hint">Search by 12-digit account number or customer name.</p>
          </div>
          @if (selectedAccount(); as acc) {
            <button type="button" class="cb-btn cb-btn--ghost cb-btn--sm" (click)="clearSelection()">
              Change Account
            </button>
          }
        </div>

        <div class="search-row">
          <div class="search-input-wrap">
            <mat-icon aria-hidden="true">search</mat-icon>
            <input
              id="branch-account-search"
              type="text"
              class="cb-input search-field"
              [ngModel]="searchTerm()"
              (ngModelChange)="onSearchChange($event)"
              placeholder="Search account number (e.g. 100000000016) or customer name…" />
          </div>
        </div>

        @if (searching()) {
          <p class="cb-hint" style="margin-top: 8px;">Searching active accounts…</p>
        } @else if (searchResults().length > 0 && !selectedAccount()) {
          <div class="account-results" role="list" aria-label="Matching active customer accounts">
            @for (acc of searchResults(); track acc.id) {
              <button
                type="button"
                role="listitem"
                class="account-pick"
                (click)="selectAccount(acc)">
                <div>
                  <code class="cb-mono account-pick__num">{{ acc.accountNumber }}</code>
                  <span class="account-pick__name">{{ acc.customerName }} · {{ acc.type }}</span>
                </div>
                <div class="account-pick__right">
                  <app-status-chip [status]="acc.status" />
                  <span class="cb-tabular">{{ acc.balance | money }}</span>
                </div>
              </button>
            }
          </div>
        } @else if (hasSearched() && searchResults().length === 0 && !selectedAccount()) {
          <p class="cb-hint" style="margin-top: 8px;">No active customer accounts matched your search.</p>
        }

        @if (selectedAccount(); as acc) {
          <div class="selected-account-banner cb-glass-subtle" role="region" aria-label="Selected account details">
            <div>
              <span class="cb-eyebrow">Selected Account</span>
              <div class="selected-account-banner__title">
                <code class="cb-mono">{{ acc.accountNumber }}</code>
                <span>— {{ acc.customerName }} ({{ acc.type }})</span>
                <app-status-chip [status]="acc.status" />
              </div>
            </div>
            <div class="selected-account-banner__bal">
              <span class="cb-eyebrow">Current Balance</span>
              <app-money [amount]="acc.balance" size="large" />
            </div>
          </div>
        }
      </section>

      <!-- 2. Deposit / Withdrawal Form -->
      @if (selectedAccount(); as acc) {
        <section class="cb-card branch-card" aria-label="Branch Deposit and Withdrawal Form">
          <div class="mode-tabs" role="tablist" aria-label="Operation Type">
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="operationType() === 'DEPOSIT'"
              class="mode-tab"
              [class.mode-tab--active]="operationType() === 'DEPOSIT'"
              (click)="setOperationType('DEPOSIT')">
              <mat-icon aria-hidden="true">south_west</mat-icon>
              <span>Branch Deposit</span>
            </button>
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="operationType() === 'WITHDRAWAL'"
              class="mode-tab"
              [class.mode-tab--active]="operationType() === 'WITHDRAWAL'"
              (click)="setOperationType('WITHDRAWAL')">
              <mat-icon aria-hidden="true">north_east</mat-icon>
              <span>Branch Withdrawal</span>
            </button>
          </div>

          @if (errorBanner()) {
            <div class="cb-banner cb-banner--error" role="alert" aria-live="assertive">
              <mat-icon aria-hidden="true">error_outline</mat-icon>
              <span>{{ errorBanner() }}</span>
            </div>
          }

          <form [formGroup]="form" (ngSubmit)="onSubmit()" class="branch-form" novalidate>
            <div class="branch-grid">
              <div class="cb-field">
                <label class="cb-label" for="branch-amount">Amount (INR) <span class="required-indicator">*</span></label>
                <input
                  id="branch-amount"
                  type="text"
                  inputmode="decimal"
                  class="cb-input cb-mono"
                  [class.cb-input--invalid]="form.controls.amount.touched && (form.controls.amount.invalid || !!amountValidationError())"
                  formControlName="amount"
                  placeholder="1000.00" />
                <span class="cb-hint">Max ₹2,00,000.00 per counter transaction.</span>
                @if (form.controls.amount.touched && amountValidationError()) {
                  <span class="cb-error-text">{{ amountValidationError() }}</span>
                }
              </div>

              <div class="cb-field">
                <label class="cb-label" for="branch-method">Payment Method <span class="required-indicator">*</span></label>
                <select id="branch-method" class="cb-select" formControlName="paymentMethod">
                  <option value="CASH">Cash</option>
                  <option value="CHEQUE">Cheque</option>
                  <option value="DD">Demand Draft (DD)</option>
                </select>
              </div>
            </div>

            <div class="branch-grid">
              <div class="cb-field">
                <label class="cb-label" for="branch-receipt">Receipt Reference <span class="required-indicator">*</span></label>
                <div class="receipt-input-row">
                  <input
                    id="branch-receipt"
                    type="text"
                    maxlength="40"
                    class="cb-input cb-mono"
                    [class.cb-input--invalid]="form.controls.receiptReference.touched && form.controls.receiptReference.invalid"
                    formControlName="receiptReference"
                    placeholder="e.g. RCPT-2026-001" />
                  <button type="button" class="cb-btn cb-btn--secondary cb-btn--sm" (click)="generateReceiptRef()">
                    Generate
                  </button>
                </div>
                @if (form.controls.receiptReference.touched && form.controls.receiptReference.invalid) {
                  <span class="cb-error-text">Receipt reference must be 3–40 characters</span>
                }
              </div>

              <div class="cb-field">
                <label class="cb-label" for="branch-remarks">Remarks (Optional)</label>
                <input
                  id="branch-remarks"
                  type="text"
                  maxlength="300"
                  class="cb-input"
                  formControlName="remarks"
                  placeholder="Counter slip note or instrument number" />
              </div>
            </div>

            <div class="branch-actions">
              <button type="submit" class="cb-btn cb-btn--primary" [disabled]="submitting()">
                @if (submitting()) {
                  <mat-spinner diameter="16" />
                  <span>Posting {{ operationType() === 'DEPOSIT' ? 'Deposit' : 'Withdrawal' }}…</span>
                } @else {
                  <span>{{ operationType() === 'DEPOSIT' ? 'Submit Branch Deposit' : 'Submit Branch Withdrawal' }}</span>
                }
              </button>
            </div>
          </form>
        </section>
      }

      <!-- 3. Receipt Card -->
      @if (receipt(); as r) {
        <section class="cb-card branch-card receipt-card" role="status" aria-live="polite" aria-label="Branch Transaction Receipt">
          <div class="receipt-card__head">
            <div class="receipt-card__badge">
              <mat-icon aria-hidden="true">check_circle</mat-icon>
              <div>
                <h2 class="branch-card__title">{{ r.type }} Posted Successfully</h2>
                <p class="cb-hint">{{ r.createdAt | date:'medium' }}</p>
              </div>
            </div>
            <span class="cb-mono receipt-ref-pill">{{ r.reference }}</span>
          </div>

          <div class="receipt-grid">
            <div class="receipt-row">
              <span class="receipt-label">Amount</span>
              <span class="receipt-value cb-tabular">{{ r.amount | money }}</span>
            </div>
            <div class="receipt-row">
              <span class="receipt-label">Updated Account Balance</span>
              <span class="receipt-value cb-tabular">{{ r.balanceAfter | money }}</span>
            </div>
            <div class="receipt-row">
              <span class="receipt-label">Payment Method</span>
              <span class="receipt-value">{{ r.paymentMethod }}</span>
            </div>
            <div class="receipt-row">
              <span class="receipt-label">Receipt Reference</span>
              <span class="receipt-value"><code class="cb-mono">{{ r.receiptReference }}</code></span>
            </div>
            @if (r.remarks) {
              <div class="receipt-row">
                <span class="receipt-label">Remarks</span>
                <span class="receipt-value">{{ r.remarks }}</span>
              </div>
            }
          </div>
        </section>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .branch-wrap { padding: 0 0 var(--cb-space-xl); max-width: 960px; margin: 0 auto; display: flex; flex-direction: column; gap: var(--cb-space-lg); }
    .branch-card { padding: var(--cb-space-lg); display: flex; flex-direction: column; gap: var(--cb-space-md); }
    .branch-card__head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
    .branch-card__title { font-family: var(--cb-font-display); font-size: 22px; font-weight: 500; letter-spacing: -0.015em; margin: 0; color: var(--cb-ink); }
    .search-input-wrap { position: relative; display: flex; align-items: center; }
    .search-input-wrap mat-icon { position: absolute; left: 12px; color: var(--cb-ink-secondary); pointer-events: none; }
    .search-field { padding-left: 38px; width: 100%; }
    .account-results { display: flex; flex-direction: column; gap: 8px; }
    .account-pick {
      display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;
      padding: 12px 14px; border: 1px solid var(--cb-border); border-radius: var(--cb-radius-sm);
      background: var(--cb-pale-lilac); cursor: pointer; text-align: left;
      transition: border-color var(--cb-transition), background-color var(--cb-transition), transform var(--cb-transition);
      &:hover { border-color: var(--cb-slate-blue); background: var(--cb-mist-blue); transform: translateY(-1px); }
      &:active { transform: scale(0.99); }
      &__num { font-weight: 600; margin-right: 10px; color: var(--cb-ink); }
      &__name { font-size: 13.5px; color: var(--cb-ink-secondary); }
      &__right { display: flex; align-items: center; gap: 10px; font-weight: 600; color: var(--cb-ink); }
    }
    .selected-account-banner {
      display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;
      padding: 14px 16px; border-radius: var(--cb-radius-md);
      &__title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 4px; font-weight: 500; color: var(--cb-ink); }
      &__bal { text-align: right; display: flex; flex-direction: column; gap: 2px; }
      @media (max-width: 520px) { &__bal { text-align: left; } }
    }
    .mode-tabs { display: flex; gap: 8px; border-bottom: 1px solid var(--cb-border); padding-bottom: 12px; flex-wrap: wrap; }
    .mode-tab {
      display: inline-flex; align-items: center; gap: 6px; padding: 8px 16px;
      border-radius: var(--cb-radius-full); border: 1px solid var(--cb-border);
      background: var(--cb-pale-lilac); color: var(--cb-ink-secondary); font-size: 13.5px; font-weight: 600; cursor: pointer;
      transition: background-color var(--cb-transition), color var(--cb-transition), border-color var(--cb-transition), transform var(--cb-transition);
      mat-icon { font-size: 18px; width: 18px; height: 18px; }
      &:hover { background: var(--cb-mist-blue); color: var(--cb-ink); }
      &:active { transform: scale(0.98); }
      &--active {
        background: var(--cb-deep-navy); color: var(--cb-warm-paper); border-color: var(--cb-deep-navy);
        &:hover { background: var(--cb-navy); color: var(--cb-warm-paper); }
      }
    }
    .branch-form { display: flex; flex-direction: column; gap: var(--cb-space-md); }
    .branch-grid { display: grid; grid-template-columns: 1fr 1fr; gap: var(--cb-space-md); @media (max-width: 640px) { grid-template-columns: 1fr; } }
    .receipt-input-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .branch-actions { display: flex; justify-content: flex-end; }
    .receipt-card { border-left: 4px solid var(--cb-success); }
    .receipt-card__head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
    .receipt-card__badge { display: flex; align-items: center; gap: 10px; mat-icon { color: var(--cb-success); font-size: 26px; width: 26px; height: 26px; } }
    .receipt-ref-pill { font-size: 12px; padding: 4px 10px; border-radius: var(--cb-radius-xs); background: var(--cb-pale-lilac); color: var(--cb-ink); border: 1px solid var(--cb-border); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminBranchOperationsComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly idempotency = inject(IdempotencyService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly searchTerm = signal('');
  readonly searching = signal(false);
  readonly hasSearched = signal(false);
  readonly searchResults = signal<AdminAccountItem[]>([]);
  readonly selectedAccount = signal<AdminAccountItem | null>(null);

  readonly operationType = signal<'DEPOSIT' | 'WITHDRAWAL'>('DEPOSIT');
  readonly submitting = signal(false);
  readonly errorBanner = signal<string | null>(null);
  readonly receipt = signal<BranchTransactionResponse | null>(null);

  private readonly search$ = new Subject<string>();
  private idempotencyKey = '';

  readonly form = this.fb.group({
    amount: ['', [Validators.required]],
    paymentMethod: ['CASH' as BranchPaymentMethod, [Validators.required]],
    receiptReference: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(40)]],
    remarks: ['', [Validators.maxLength(300)]],
  });

  readonly amountValidationError = computed(() => {
    const raw = this.form.controls.amount.value;
    if (!raw || !raw.trim()) return 'Amount is required';
    const paise = parseToPaise(raw);
    if (paise === null) return 'Enter a valid amount (max 2 decimal places)';
    if (paise <= 0) return 'Amount must be greater than zero';
    if (paise > 20_000_000) return 'Maximum single counter transaction is ₹2,00,000.00';
    return null;
  });

  ngOnInit(): void {
    this.idempotencyKey = this.idempotency.renew();

    this.search$
      .pipe(debounceTime(250), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(q => this.runAccountSearch(q));

    const acctNum = this.route.snapshot.queryParamMap.get('accountNumber');
    if (acctNum) {
      this.searchTerm.set(acctNum);
      this.runAccountSearch(acctNum, true);
    } else {
      this.runAccountSearch('');
    }
  }

  onSearchChange(val: string): void {
    this.searchTerm.set(val);
    this.selectedAccount.set(null);
    this.search$.next(val);
  }

  private runAccountSearch(q: string, autoPickExact = false): void {
    this.searching.set(true);
    this.adminService.getAccounts({ q: q.trim() || undefined, status: 'ACTIVE', page: 0, size: 10 }).subscribe({
      next: res => {
        const customerAccounts = (res.content ?? []).filter(a => a.kind === 'CUSTOMER');
        this.searchResults.set(customerAccounts);
        this.hasSearched.set(true);
        this.searching.set(false);
        if (autoPickExact && customerAccounts.length === 1) {
          this.selectAccount(customerAccounts[0]);
        }
      },
      error: () => {
        this.searching.set(false);
      },
    });
  }

  selectAccount(acc: AdminAccountItem): void {
    this.selectedAccount.set(acc);
    this.errorBanner.set(null);
    this.receipt.set(null);
    this.generateReceiptRef();
  }

  clearSelection(): void {
    this.selectedAccount.set(null);
    this.errorBanner.set(null);
    this.receipt.set(null);
    this.runAccountSearch(this.searchTerm());
  }

  setOperationType(type: 'DEPOSIT' | 'WITHDRAWAL'): void {
    this.operationType.set(type);
    this.errorBanner.set(null);
    this.receipt.set(null);
    this.idempotencyKey = this.idempotency.renew();
    this.generateReceiptRef();
  }

  generateReceiptRef(): void {
    const prefix = this.operationType() === 'DEPOSIT' ? 'BR-DEP' : 'BR-WDR';
    const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
    this.form.controls.receiptReference.setValue(`${prefix}-${rand}`);
  }

  onSubmit(): void {
    this.form.markAllAsTouched();
    const acc = this.selectedAccount();
    if (!acc || this.form.invalid || this.amountValidationError() || this.submitting()) {
      return;
    }

    const v = this.form.getRawValue();
    const amountNum = Number(v.amount.trim());
    const opLabel = this.operationType() === 'DEPOSIT' ? 'Branch Deposit' : 'Branch Withdrawal';

    const ref = this.dialog.open(ConfirmDialogComponent, {
      width: '440px',
      data: {
        title: `Confirm ${opLabel}`,
        message: `${opLabel} of ₹${amountNum.toFixed(2)} via ${v.paymentMethod} for account ${acc.accountNumber} (${acc.customerName})? Receipt: ${v.receiptReference.trim()}`,
        confirmLabel: `Confirm ${opLabel}`,
        cancelLabel: 'Cancel',
        destructive: this.operationType() === 'WITHDRAWAL',
      },
    });

    ref.afterClosed().subscribe(confirmed => {
      if (!confirmed) return;
      this.executeOperation(acc, {
        amount: amountNum,
        paymentMethod: v.paymentMethod,
        receiptReference: v.receiptReference.trim(),
        remarks: v.remarks.trim() || undefined,
      });
    });
  }

  private executeOperation(
    acc: AdminAccountItem,
    payload: { amount: number; paymentMethod: BranchPaymentMethod; receiptReference: string; remarks?: string }
  ): void {
    this.submitting.set(true);
    this.errorBanner.set(null);

    const call$ =
      this.operationType() === 'DEPOSIT'
        ? this.adminService.branchDeposit(acc.id, payload, this.idempotencyKey)
        : this.adminService.branchWithdrawal(acc.id, payload, this.idempotencyKey);

    call$.subscribe({
      next: res => {
        this.submitting.set(false);
        this.receipt.set(res);
        this.selectedAccount.update(a => (a ? { ...a, balance: res.balanceAfter } : a));
        this.idempotencyKey = this.idempotency.renew();
        this.form.patchValue({ amount: '', remarks: '' });
        this.generateReceiptRef();
        this.notification.success(`${res.type} posted successfully (${res.reference}).`);
      },
      error: (err: ApiError) => {
        this.submitting.set(false);
        if (err?.status === 422 || err?.status === 400) {
          this.idempotencyKey = this.idempotency.renew();
        }
        this.errorBanner.set(err?.message || 'Unable to process branch operation.');
      },
    });
  }
}
