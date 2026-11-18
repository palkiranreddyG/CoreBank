import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  OnInit,
  input,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { MoneyComponent } from '../../../shared/components/money/money.component';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { NotificationService } from '../../../core/services/notification.service';
import { AccountsService, Account, TransactionItem } from '../../../core/api';

@Component({
  selector: 'app-account-detail',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    PageHeaderComponent,
    MoneyComponent,
    StatusChipComponent,
    LoadingSkeletonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
  ],
  template: `
    <div class="account-detail-page">
      <nav class="breadcrumb-nav" aria-label="Breadcrumb">
        <a mat-button routerLink="/app/accounts" class="back-btn">
          <mat-icon>arrow_back</mat-icon>
          <span>Back to Accounts</span>
        </a>
      </nav>

      @if (loading()) {
        <div class="skeleton-container" aria-label="Loading account details">
          <app-loading-skeleton type="card" [rows]="1" />
          <div class="skeleton-gap"></div>
          <app-loading-skeleton type="table" [rows]="3" />
        </div>
      } @else if (error()) {
        <app-error-state
          title="Account Details Unavailable"
          [message]="error()!"
          [showRetry]="true"
          (retry)="loadAccountDetails()" />
      } @else if (account()) {
        @let acc = account()!;

        <app-page-header
          eyebrow="Account Details"
          [title]="acc.type + ' Account'"
          [subtitle]="'Account Number: ' + acc.accountNumber" />

        <!-- Status Warning Banners for Frozen and Closed Accounts -->
        @if (acc.status === 'FROZEN') {
          <div class="status-banner status-banner--frozen" role="alert">
            <mat-icon class="status-banner__icon">lock</mat-icon>
            <div class="status-banner__content">
              <strong>Account is Frozen — Contact support</strong>
              <p>Transactions and outgoing transfers are currently restricted on this account. Please contact customer support to unfreeze your account.</p>
            </div>
          </div>
        } @else if (acc.status === 'CLOSED') {
          <div class="status-banner status-banner--closed" role="status">
            <mat-icon class="status-banner__icon">block</mat-icon>
            <div class="status-banner__content">
              <strong>Account is Closed — Read-only</strong>
              <p>This account has been closed. Historical statements and transactions remain accessible in read-only mode, but no new transactions can occur.</p>
            </div>
          </div>
        }

        <!-- Account Core Overview Card -->
        <section class="account-card" aria-label="Account Overview">
          <div class="account-card__header">
            <div>
              <span class="account-card__type-tag">{{ acc.type }} Account</span>
              <div class="account-card__number-wrap">
                <span class="account-card__full-number cb-tabular">{{ acc.accountNumber }}</span>
                <button
                  mat-icon-button
                  type="button"
                  (click)="copyAccountNumber(acc.accountNumber)"
                  matTooltip="Copy account number"
                  aria-label="Copy full account number">
                  <mat-icon>content_copy</mat-icon>
                </button>
              </div>
            </div>
            <div class="account-card__status-col">
              <app-status-chip [status]="acc.status" />
              <span class="account-card__currency">{{ acc.currency }}</span>
            </div>
          </div>

          <div class="account-card__metrics">
            <div class="metric-cell">
              <span class="metric-label">Current Balance</span>
              <div class="metric-value">
                <app-money [amount]="acc.balance" size="large" />
              </div>
            </div>

            <div class="metric-cell">
              <span class="metric-label">Account Created</span>
              <span class="metric-text cb-tabular">{{ acc.createdAt | date:'mediumDate' }}</span>
            </div>

            <div class="metric-cell">
              <span class="metric-label">Last Transaction</span>
              <span class="metric-text cb-tabular">
                {{ acc.lastTransactionAt ? (acc.lastTransactionAt | date:'medium') : 'No transactions yet' }}
              </span>
            </div>
          </div>
        </section>

        <!-- Mini-Statement Section -->
        <section class="statement-card" aria-labelledby="mini-statement-title">
          <div class="statement-card__header">
            <div>
              <h2 id="mini-statement-title" class="statement-card__title">Recent Mini-Statement</h2>
              <p class="statement-card__subtitle">Last 5 ledger-verified transactions for this account</p>
            </div>
            <div class="statement-card__actions">
              <a mat-stroked-button routerLink="/app/history" [queryParams]="{ accountId: acc.id }">
                <mat-icon>history</mat-icon>
                <span>Full History</span>
              </a>
              <a mat-stroked-button routerLink="/app/statements" [queryParams]="{ accountId: acc.id }">
                <mat-icon>description</mat-icon>
                <span>Statement</span>
              </a>
            </div>
          </div>

          @if (miniStatement().length === 0) {
            <app-empty-state
              icon="receipt_long"
              title="No transactions yet"
              description="No ledger activity has occurred on this account." />
          } @else {
            <div class="transactions-table-wrap">
              <table class="cb-table" aria-label="Mini statement transaction table">
                <thead>
                  <tr>
                    <th scope="col">Date & Time</th>
                    <th scope="col">Reference</th>
                    <th scope="col">Description</th>
                    <th scope="col" class="cb-tabular text-right">Amount</th>
                    <th scope="col" class="cb-tabular text-right">Balance After</th>
                  </tr>
                </thead>
                <tbody>
                  @for (tx of miniStatement(); track tx.transactionId) {
                    <tr>
                      <td class="cb-tabular tx-date-cell">
                        {{ tx.postedAt | date:'short' }}
                      </td>
                      <td class="cb-tabular tx-ref-cell">
                        <code>{{ tx.reference }}</code>
                      </td>
                      <td class="tx-desc-cell">
                        <span class="tx-type-tag">{{ tx.type }}</span>
                        <span class="tx-desc-text">{{ tx.description || '—' }}</span>
                      </td>
                      <td class="text-right">
                        <div
                          class="tx-amount-badge"
                          [class.tx-amount-badge--cr]="tx.direction === 'CR'"
                          [class.tx-amount-badge--dr]="tx.direction === 'DR'"
                          [attr.aria-label]="(tx.direction === 'CR' ? 'Credit: +' : 'Debit: -') + tx.amount">
                          <span class="direction-badge" aria-hidden="true">{{ tx.direction }}</span>
                          <span class="amount-sign">{{ tx.direction === 'CR' ? '+' : '−' }}</span>
                          <app-money [amount]="tx.amount" />
                        </div>
                      </td>
                      <td class="text-right cb-tabular">
                        <app-money [amount]="tx.balanceAfter" />
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .account-detail-page { max-width: 1040px; }
    .breadcrumb-nav { margin-bottom: var(--cb-space-sm); }
    .back-btn { color: var(--cb-ink-secondary); padding-left: 0; mat-icon { margin-right: 4px; } }
    .skeleton-container { display: flex; flex-direction: column; gap: var(--cb-space-md); margin-top: var(--cb-space-md); }
    .skeleton-gap { height: var(--cb-space-sm); }
    .account-card { background: var(--cb-surface); border: 1px solid var(--cb-border); border-radius: var(--cb-radius-lg); padding: var(--cb-space-lg); box-shadow: var(--cb-shadow-1); margin-bottom: var(--cb-space-xl); }
    .account-card__header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid var(--cb-border); padding-bottom: var(--cb-space-md); margin-bottom: var(--cb-space-lg); flex-wrap: wrap; gap: var(--cb-space-sm); }
    .account-card__type-tag { font-size: 12px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.5px; color: var(--cb-ink-secondary); display: block; margin-bottom: 4px; }
    .account-card__number-wrap { display: flex; align-items: center; gap: var(--cb-space-xs); }
    .account-card__full-number { font-size: 22px; font-weight: 600; letter-spacing: 0.05em; color: var(--cb-ink); }
    .account-card__status-col { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
    .account-card__currency { font-size: 12px; color: var(--cb-slate); font-weight: 500; }
    .account-card__metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: var(--cb-space-lg); }
    .metric-cell { display: flex; flex-direction: column; gap: 4px; }
    .metric-label { font-size: 12px; font-weight: 500; color: var(--cb-ink-secondary); text-transform: uppercase; letter-spacing: 0.3px; }
    .metric-value { margin-top: 4px; }
    .metric-text { font-size: 15px; color: var(--cb-ink); font-weight: 480; }
    .statement-card { background: var(--cb-surface); border: 1px solid var(--cb-border); border-radius: var(--cb-radius-lg); box-shadow: var(--cb-shadow-1); padding: var(--cb-space-lg); }
    .statement-card__header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: var(--cb-space-md); flex-wrap: wrap; gap: var(--cb-space-sm); }
    .statement-card__title { font-size: 18px; font-weight: 500; color: var(--cb-ink); margin: 0; }
    .statement-card__subtitle { font-size: 13px; color: var(--cb-ink-secondary); margin: 2px 0 0 0; }
    .statement-card__actions { display: flex; gap: var(--cb-space-xs); }
    .transactions-table-wrap { overflow-x: auto; margin-top: var(--cb-space-sm); }
    .text-right { text-align: right; }
    .tx-date-cell { white-space: nowrap; color: var(--cb-slate); }
    .tx-ref-cell code { font-size: 12px; background: var(--cb-lavender); padding: 2px 6px; border-radius: var(--cb-radius-xs); color: var(--cb-ink); }
    .tx-desc-cell { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .tx-type-tag { font-size: 10px; font-weight: 600; background: #f1f2f6; color: var(--cb-ink-secondary); padding: 2px 6px; border-radius: var(--cb-radius-xs); text-transform: uppercase; }
    .tx-desc-text { color: var(--cb-ink); }
    @media (max-width: 600px) { .account-card__metrics { grid-template-columns: 1fr; gap: var(--cb-space-md); } .statement-card__header { flex-direction: column; align-items: stretch; } .statement-card__actions { margin-top: var(--cb-space-xs); } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly accountsService = inject(AccountsService);
  private readonly notificationService = inject(NotificationService);

  readonly idInput = input<string | undefined>(undefined, { alias: 'id' });

  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly account = signal<Account | null>(null);
  readonly miniStatement = signal<TransactionItem[]>([]);

  ngOnInit(): void {
    this.loadAccountDetails();
  }

  loadAccountDetails(): void {
    const rawId = this.idInput() ?? this.route.snapshot.paramMap.get('id');
    const accountId = Number(rawId);

    if (!rawId || isNaN(accountId)) {
      this.error.set('Invalid account identifier specified.');
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    this.error.set(null);

    this.accountsService.getAccountById(accountId).subscribe({
      next: (account) => {
        this.account.set(account);
        this.fetchMiniStatement(accountId);
      },
      error: (err) => {
        this.error.set(err.error?.message || err.message || 'Failed to load account details.');
        this.loading.set(false);
      },
    });
  }

  private fetchMiniStatement(accountId: number): void {
    this.accountsService.getMiniStatement(accountId).subscribe({
      next: (items) => {
        this.miniStatement.set(items);
        this.loading.set(false);
      },
      error: () => {
        // Mini-statement failure should not block viewing the account details
        this.miniStatement.set([]);
        this.loading.set(false);
      },
    });
  }

  copyAccountNumber(num: string): void {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(num);
      this.notificationService.info('Account number copied to clipboard');
    }
  }
}
