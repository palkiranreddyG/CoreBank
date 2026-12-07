import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  OnInit,
  input,
} from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { MoneyComponent } from '../../../shared/components/money/money.component';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { BalanceVisibilityService } from '../../../shared/services/balance-visibility.service';
import { isCreditDirection } from '../../../shared/utils/money.utils';
import { NotificationService } from '../../../core/services/notification.service';
import { AccountsService, Account, TransactionItem } from '../../../core/api';

@Component({
  selector: 'app-account-detail',
  standalone: true,
  imports: [
    CommonModule,
    DatePipe,
    RouterLink,
    MatIconModule,
    PageHeaderComponent,
    MoneyComponent,
    StatusChipComponent,
    LoadingSkeletonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
  ],
  template: `
    <div class="account-detail-page cb-page-enter">
      <nav class="breadcrumb-nav" aria-label="Breadcrumb">
        <a routerLink="/app/accounts" class="cb-btn cb-btn--ghost cb-btn--sm">
          <mat-icon aria-hidden="true">arrow_back</mat-icon>
          <span>Back to Accounts</span>
        </a>
      </nav>

      @if (loading()) {
        <app-loading-skeleton type="card" [rows]="2" />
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
          [subtitle]="'Account Number: ' + acc.accountNumber">
          <div actions class="detail-actions">
            @if (acc.status === 'ACTIVE') {
              <a routerLink="/app/payments" [queryParams]="{ fromAccountId: acc.id }" class="cb-btn cb-btn--primary">
                <mat-icon aria-hidden="true">send</mat-icon>
                <span>Send money</span>
              </a>
            }
            <a routerLink="/app/statements" [queryParams]="{ accountId: acc.id }" class="cb-btn cb-btn--secondary">
              <mat-icon aria-hidden="true">description</mat-icon>
              <span>Statement</span>
            </a>
          </div>
        </app-page-header>

        @if (acc.status === 'FROZEN') {
          <div class="cb-banner cb-banner--warning" role="alert">
            <mat-icon aria-hidden="true">lock</mat-icon>
            <div>
              <strong>Account is Frozen — Contact support</strong>
              <p>Outgoing transfers are restricted on this account while frozen.</p>
            </div>
          </div>
        } @else if (acc.status === 'CLOSED') {
          <div class="cb-banner cb-banner--closed" role="status">
            <mat-icon aria-hidden="true">block</mat-icon>
            <div>
              <strong>Account is Closed — Read-only</strong>
              <p>Historical statements and ledger entries remain accessible in read-only mode.</p>
            </div>
          </div>
        }

        <section class="cb-card cb-glass-subtle account-summary" aria-label="Account Overview">
          <div class="account-summary__top">
            <div>
              <span class="cb-eyebrow">{{ acc.type }} Account · {{ acc.currency }}</span>
              <div class="account-summary__number-row">
                <span class="account-summary__number cb-mono">{{ acc.accountNumber }}</span>
                <button
                  type="button"
                  class="cb-icon-btn"
                  (click)="copyAccountNumber(acc.accountNumber)"
                  aria-label="Copy full account number">
                  <mat-icon aria-hidden="true">content_copy</mat-icon>
                </button>
              </div>
            </div>
            <app-status-chip [status]="acc.status" />
          </div>

          <div class="account-summary__metrics">
            <div>
              <span class="cb-eyebrow">Current Balance</span>
              <div style="margin-top:4px;">
                <app-money [amount]="acc.balance" size="large" [masked]="visibility.hidden()" />
              </div>
            </div>
            <div>
              <span class="cb-eyebrow">Opened</span>
              <p class="metric-val">{{ acc.createdAt | date:'mediumDate' }}</p>
            </div>
            <div>
              <span class="cb-eyebrow">Last Activity</span>
              <p class="metric-val">{{ acc.lastTransactionAt ? (acc.lastTransactionAt | date:'medium') : 'No transactions yet' }}</p>
            </div>
          </div>
        </section>

        <section class="cb-card" aria-labelledby="mini-statement-title">
          <div class="mini-head">
            <div>
              <h2 id="mini-statement-title" class="section-title">Recent Mini-Statement</h2>
              <p class="cb-hint">Latest ledger-verified entries on this account</p>
            </div>
            <div class="statement-card__actions">
              <a routerLink="/app/history" [queryParams]="{ accountId: acc.id }" class="cb-btn cb-btn--secondary cb-btn--sm">
                Full History
              </a>
              <a routerLink="/app/statements" [queryParams]="{ accountId: acc.id }" class="cb-btn cb-btn--secondary cb-btn--sm">
                Statement
              </a>
            </div>
          </div>

          @if (miniStatement().length === 0) {
            <app-empty-state
              icon="receipt_long"
              title="No transactions yet"
              description="No ledger activity has occurred on this account." />
          } @else {
            <div class="cb-table-wrapper">
              <table class="cb-table" aria-label="Mini statement table">
                <thead>
                  <tr>
                    <th scope="col">Date &amp; Time</th>
                    <th scope="col">Reference</th>
                    <th scope="col">Description</th>
                    <th scope="col" class="cb-col-right">Amount</th>
                    <th scope="col" class="cb-col-right">Balance After</th>
                  </tr>
                </thead>
                <tbody>
                  @for (tx of miniStatement(); track tx.transactionId) {
                    @let credit = isCredit(tx.direction);
                    <tr>
                      <td class="cb-tabular" style="white-space:nowrap;">{{ tx.postedAt | date:'short' }}</td>
                      <td><code class="cb-mono">{{ tx.reference }}</code></td>
                      <td>
                        <span class="type-chip type-chip--{{ tx.type.toLowerCase() }}">{{ tx.type }}</span>
                        <span style="margin-left:8px;">{{ tx.description || '—' }}</span>
                      </td>
                      <td class="cb-col-right cb-tabular" [class.cb-credit]="credit" [class.cb-debit]="!credit">
                        {{ credit ? '+' : '−' }}<app-money [amount]="tx.amount" />
                      </td>
                      <td class="cb-col-right cb-tabular">
                        <app-money [amount]="tx.balanceAfter" [masked]="visibility.hidden()" />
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
    .breadcrumb-nav { margin-bottom: 10px; }
    .detail-actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .account-summary { margin-bottom: var(--cb-space-xl); }
    .account-summary__top {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
      padding-bottom: var(--cb-space-md); border-bottom: 1px solid var(--cb-border); margin-bottom: var(--cb-space-md);
    }
    .account-summary__number-row { display: flex; align-items: center; gap: 10px; margin-top: 6px; }
    .account-summary__number { font-size: 20px; font-weight: 600; letter-spacing: 0.04em; }
    .account-summary__metrics {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: var(--cb-space-lg);
    }
    .metric-val { font-size: 14.5px; font-weight: 500; margin-top: 6px; }
    .mini-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: var(--cb-space-md); flex-wrap: wrap; }
    .statement-card__actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .section-title { font-family: var(--cb-font-display); font-size: 22px; font-weight: 500; letter-spacing: -0.015em; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly accountsService = inject(AccountsService);
  private readonly notificationService = inject(NotificationService);
  readonly visibility = inject(BalanceVisibilityService);

  readonly idInput = input<string | undefined>(undefined, { alias: 'id' });
  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly account = signal<Account | null>(null);
  readonly miniStatement = signal<TransactionItem[]>([]);

  isCredit(direction: string): boolean {
    return isCreditDirection(direction);
  }

  ngOnInit(): void {
    this.loadAccountDetails();
  }

  loadAccountDetails(): void {
    const rawId = this.idInput() ?? this.route.snapshot.paramMap.get('id');
    const accountId = Number(rawId);

    if (!rawId || isNaN(accountId)) {
      this.error.set('Invalid account identifier.');
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    this.error.set(null);

    forkJoin({
      account: this.accountsService.getAccountById(accountId),
      mini: (this.accountsService.getMiniStatement(accountId) ?? of([])).pipe(catchError(() => of([] as TransactionItem[]))),
    }).subscribe({
      next: ({ account, mini }) => {
        this.account.set(account);
        this.miniStatement.set(mini);
        this.loading.set(false);
      },
      error: err => {
        this.error.set(err.error?.message || err.message || 'Unable to load account details.');
        this.loading.set(false);
      },
    });
  }

  copyAccountNumber(accNum: string): void {
    navigator.clipboard?.writeText(accNum).then(() => {
      this.notificationService.success('Account number copied to clipboard.');
    });
  }
}
