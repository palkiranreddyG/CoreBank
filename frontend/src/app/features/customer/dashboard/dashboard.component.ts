import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  computed,
  OnInit,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { StatCardComponent } from '../../../shared/components/stat-card/stat-card.component';
import { MoneyComponent } from '../../../shared/components/money/money.component';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip.component';
import { MaskedAccountPipe } from '../../../shared/pipes/masked-account.pipe';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import {
  AccountsService,
  CustomersService,
  Account,
  CustomerProfile,
  MergedTransactionItem,
} from '../../../core/api';
import { OpenAccountDialogComponent } from '../accounts/open-account-dialog.component';

@Component({
  selector: 'app-customer-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatDialogModule,
    PageHeaderComponent,
    StatCardComponent,
    MoneyComponent,
    StatusChipComponent,
    MaskedAccountPipe,
    LoadingSkeletonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
  ],
  template: `
    <div class="customer-dashboard">
      @if (loading()) {
        <app-page-header
          eyebrow="Customer Portal"
          title="Dashboard"
          subtitle="Loading your accounts and financial activity…" />
        <div class="dashboard-skeleton-wrap" aria-label="Loading dashboard">
          <app-loading-skeleton type="card" [rows]="3" />
          <div class="skeleton-spacer"></div>
          <app-loading-skeleton type="table" [rows]="3" />
        </div>
      } @else if (error()) {
        <app-page-header
          eyebrow="Customer Portal"
          title="Dashboard"
          subtitle="Overview of your accounts and recent activity" />
        <app-error-state
          title="Unable to Load Dashboard"
          [message]="error()!"
          [showRetry]="true"
          (retry)="loadDashboardData()" />
      } @else if (accounts().length === 0) {
        <app-page-header
          eyebrow="Customer Portal"
          [title]="greetingText()"
          subtitle="Welcome to CoreBank. Get started by opening your first bank account." />
        <app-empty-state
          icon="account_balance"
          title="Open your first account"
          description="You do not have any bank accounts yet. Open a savings or current account to deposit funds and begin transacting."
          actionLabel="Open Account"
          (action)="openAccountDialog()" />
      } @else {
        <app-page-header
          eyebrow="Customer Portal"
          [title]="greetingText()"
          subtitle="Overview of your accounts, verified balances, and recent ledger activity" />

        <!-- KPI Cards Grid -->
        <section class="kpi-grid" aria-label="Key account metrics">
          <app-stat-card
            label="Total Available Balance"
            [value]="totalBalance()"
            [isMoney]="true"
            [trend]="nonClosedCountText()"
            [trendPositive]="true" />

          <app-stat-card
            label="Primary Savings"
            [value]="primarySavingsBalance()"
            [isMoney]="true"
            trend="Excludes closed accounts"
            [trendPositive]="true" />

          <app-stat-card
            label="Active Accounts"
            [value]="activeCount()"
            [isMoney]="false"
            [trend]="activeAccountsSummary()"
            [trendPositive]="true" />
        </section>

        <!-- Main Dashboard Split: Accounts + Recent Transactions -->
        <div class="dashboard-content">
          <!-- Accounts Column -->
          <section class="dashboard-card accounts-card" aria-labelledby="accounts-heading">
            <div class="dashboard-card__header">
              <div>
                <h2 id="accounts-heading" class="dashboard-card__title">Your Accounts</h2>
                <p class="dashboard-card__subtitle">Verified balances and operational status</p>
              </div>
              <a mat-button color="primary" routerLink="/app/accounts" class="view-all-link">
                <span>View All</span>
                <mat-icon>chevron_right</mat-icon>
              </a>
            </div>

            <div class="accounts-list" role="list" aria-label="Accounts list">
              @for (acc of accounts(); track acc.id) {
                <article
                  class="account-item"
                  role="listitem"
                  [routerLink]="['/app/accounts', acc.id]"
                  tabindex="0"
                  [attr.aria-label]="acc.type + ' account ending in ' + (acc.accountNumber.slice(-4))">
                  <div class="account-item__info">
                    <div class="account-item__title-row">
                      <span class="account-item__type">{{ acc.type }} Account</span>
                      <app-status-chip [status]="acc.status" />
                    </div>
                    <span class="account-item__num cb-tabular">{{ acc.accountNumber | maskedAccount:true }}</span>
                  </div>
                  <div class="account-item__balance">
                    <app-money [amount]="acc.balance" size="large" />
                  </div>
                </article>
              }
            </div>

            <!-- Quick Actions: Deposit, Withdraw, Transfer, Statement -->
            <div class="quick-actions-bar" aria-label="Quick banking actions">
              <span class="quick-actions-label">Quick Actions</span>
              <div class="quick-actions-grid">
                <a
                  mat-stroked-button
                  class="action-btn"
                  routerLink="/app/payments"
                  [queryParams]="{ action: 'deposit' }"
                  aria-label="Deposit funds">
                  <mat-icon>south_west</mat-icon>
                  <span>Deposit</span>
                </a>
                <a
                  mat-stroked-button
                  class="action-btn"
                  routerLink="/app/payments"
                  [queryParams]="{ action: 'withdraw' }"
                  aria-label="Withdraw funds">
                  <mat-icon>north_east</mat-icon>
                  <span>Withdraw</span>
                </a>
                <a
                  mat-flat-button
                  color="primary"
                  class="action-btn action-btn--primary"
                  routerLink="/app/payments"
                  [queryParams]="{ action: 'transfer' }"
                  aria-label="Transfer funds">
                  <mat-icon>swap_horiz</mat-icon>
                  <span>Transfer</span>
                </a>
                <a
                  mat-stroked-button
                  class="action-btn"
                  routerLink="/app/statements"
                  aria-label="View bank statements">
                  <mat-icon>receipt_long</mat-icon>
                  <span>Statement</span>
                </a>
              </div>
            </div>
          </section>

          <!-- Recent Activity Column -->
          <section class="dashboard-card transactions-card" aria-labelledby="activity-heading">
            <div class="dashboard-card__header">
              <div>
                <h2 id="activity-heading" class="dashboard-card__title">Recent Activity</h2>
                <p class="dashboard-card__subtitle">Latest ledger-verified transactions</p>
              </div>
              <a mat-button color="primary" routerLink="/app/history" class="view-all-link">
                <span>History</span>
                <mat-icon>chevron_right</mat-icon>
              </a>
            </div>

            @if (recentActivity().length === 0) {
              <div class="empty-activity-notice" role="status">
                <mat-icon class="empty-activity-icon">receipt</mat-icon>
                <p class="empty-activity-title">No recent activity</p>
                <span class="empty-activity-desc">Transactions across your accounts will appear here.</span>
              </div>
            } @else {
              <div class="transactions-list" role="list" aria-label="Recent transactions list">
                @for (tx of recentActivity(); track tx.transactionId) {
                  <div class="tx-item" role="listitem">
                    <div
                      class="tx-item__icon"
                      [class.tx-item__icon--cr]="tx.direction === 'CR'"
                      [class.tx-item__icon--dr]="tx.direction === 'DR'"
                      [attr.aria-label]="tx.direction === 'CR' ? 'Credit' : 'Debit'">
                      <mat-icon aria-hidden="true">{{ tx.direction === 'CR' ? 'arrow_downward' : 'arrow_upward' }}</mat-icon>
                    </div>

                    <div class="tx-item__info">
                      <div class="tx-item__headline">
                        <span class="tx-item__desc">{{ tx.description || tx.type }}</span>
                        <span
                          class="tx-direction-tag"
                          [class.tx-direction-tag--cr]="tx.direction === 'CR'"
                          [class.tx-direction-tag--dr]="tx.direction === 'DR'">
                          {{ tx.direction }}
                        </span>
                      </div>
                      <div class="tx-item__subline">
                        <span class="tx-item__date cb-tabular">{{ tx.postedAt | date:'short' }}</span>
                        @if (tx.accountType) {
                          <span class="tx-item__acc-type">· {{ tx.accountType }}</span>
                        }
                      </div>
                    </div>

                    <div
                      class="tx-item__amount"
                      [class.tx-item__amount--cr]="tx.direction === 'CR'"
                      [class.tx-item__amount--dr]="tx.direction === 'DR'"
                      [attr.aria-label]="(tx.direction === 'CR' ? 'Credit: +' : 'Debit: -') + tx.amount">
                      <span class="tx-amount-sign" aria-hidden="true">{{ tx.direction === 'CR' ? '+' : '−' }}</span>
                      <app-money [amount]="tx.amount" />
                    </div>
                  </div>
                }
              </div>
            }
          </section>
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .customer-dashboard { max-width: 1080px; }
    .dashboard-skeleton-wrap { display: flex; flex-direction: column; gap: var(--cb-space-lg); margin-top: var(--cb-space-md); }
    .skeleton-spacer { height: var(--cb-space-md); }
    .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: var(--cb-space-lg); margin-bottom: var(--cb-space-xxl); }
    .dashboard-content { display: grid; grid-template-columns: 1fr 1fr; gap: var(--cb-space-xl); @media (max-width: 900px) { grid-template-columns: 1fr; } }
    .dashboard-card { background: var(--cb-surface); border-radius: var(--cb-radius-md); padding: var(--cb-space-xl); border: 1px solid var(--cb-border); box-shadow: var(--cb-shadow-1); display: flex; flex-direction: column; }
    .dashboard-card__header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: var(--cb-space-lg); padding-bottom: var(--cb-space-sm); border-bottom: 1px solid var(--cb-border); }
    .dashboard-card__title { font-size: 18px; font-weight: 500; color: var(--cb-ink); line-height: 1.2; margin: 0; }
    .dashboard-card__subtitle { font-size: 13px; color: var(--cb-ink-secondary); margin-top: 2px; }
    .view-all-link { font-size: 13px; display: inline-flex; align-items: center; mat-icon { font-size: 16px; width: 16px; height: 16px; } }
    .accounts-list { display: flex; flex-direction: column; gap: var(--cb-space-md); margin-bottom: var(--cb-space-xl); }
    .account-item { display: flex; justify-content: space-between; align-items: center; padding: var(--cb-space-md); background: var(--cb-surface-tint); border-radius: var(--cb-radius-md); border: 1px solid var(--cb-border); cursor: pointer; text-decoration: none; color: inherit; transition: border-color var(--cb-transition), box-shadow var(--cb-transition); &:hover { border-color: var(--cb-periwinkle); box-shadow: var(--cb-shadow-1); } }
    .account-item__title-row { display: flex; align-items: center; gap: var(--cb-space-sm); margin-bottom: 4px; }
    .account-item__type { font-size: 14px; font-weight: 500; color: var(--cb-ink); }
    .account-item__num { font-size: 13px; color: var(--cb-ink-secondary); }
    .quick-actions-bar { margin-top: auto; padding-top: var(--cb-space-md); border-top: 1px solid var(--cb-border); }
    .quick-actions-label { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.3px; color: var(--cb-ink-secondary); display: block; margin-bottom: var(--cb-space-sm); }
    .quick-actions-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: var(--cb-space-xs); }
    .action-btn { font-size: 13px; display: inline-flex; align-items: center; justify-content: center; gap: 4px; border-radius: var(--cb-radius-sm); mat-icon { font-size: 16px; width: 16px; height: 16px; } &--primary { background-color: var(--cb-primary); color: var(--cb-on-primary); } }
    .empty-activity-notice { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: var(--cb-space-xl) var(--cb-space-md); min-height: 180px; }
    .empty-activity-icon { font-size: 32px; width: 32px; height: 32px; color: var(--cb-slate); margin-bottom: var(--cb-space-xs); }
    .empty-activity-title { font-size: 15px; font-weight: 500; color: var(--cb-ink); margin: 0; }
    .empty-activity-desc { font-size: 13px; color: var(--cb-ink-secondary); margin-top: 4px; }
    .transactions-list { display: flex; flex-direction: column; gap: var(--cb-space-xs); }
    @media (max-width: 600px) { .quick-actions-grid { grid-template-columns: 1fr 1fr; } .dashboard-card { padding: var(--cb-space-md); } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerDashboardComponent implements OnInit {
  private readonly accountsService = inject(AccountsService);
  private readonly customersService = inject(CustomersService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);

  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);

  readonly profile = signal<CustomerProfile | null>(null);
  readonly accounts = signal<Account[]>([]);
  readonly recentActivity = signal<MergedTransactionItem[]>([]);

  // Greeting with customer's full name
  readonly greetingText = computed(() => {
    const name = this.profile()?.fullName;
    return name ? `Welcome back, ${name}` : 'Welcome back';
  });

  // Total balance across non-closed accounts
  readonly totalBalance = computed(() =>
    this.accounts()
      .filter(acc => acc.status !== 'CLOSED')
      .reduce((sum, acc) => sum + (Number(acc.balance) || 0), 0)
  );

  // Primary Savings balance
  readonly primarySavingsBalance = computed(() => {
    const savings = this.accounts().find(
      acc => acc.type === 'SAVINGS' && acc.status !== 'CLOSED'
    );
    return savings ? Number(savings.balance) || 0 : 0;
  });

  readonly activeCount = computed(
    () => this.accounts().filter(acc => acc.status === 'ACTIVE').length
  );

  readonly nonClosedCountText = computed(() => {
    const nonClosed = this.accounts().filter(a => a.status !== 'CLOSED').length;
    return `Across ${nonClosed} non-closed account${nonClosed === 1 ? '' : 's'}`;
  });

  readonly activeAccountsSummary = computed(() => {
    const total = this.accounts().length;
    const active = this.activeCount();
    return total > 0 ? `${active} of ${total} active` : 'No accounts';
  });

  ngOnInit(): void {
    this.loadDashboardData();
  }

  loadDashboardData(): void {
    this.loading.set(true);
    this.error.set(null);

    forkJoin({
      profile: this.customersService.getProfile().pipe(
        catchError(() => of(null as CustomerProfile | null))
      ),
      accounts: this.accountsService.getAccounts(),
    }).subscribe({
      next: ({ profile, accounts }) => {
        this.profile.set(profile);
        this.accounts.set(accounts);

        if (accounts.length === 0) {
          this.recentActivity.set([]);
          this.loading.set(false);
          return;
        }

        // Fetch mini-statements for all accounts and merge
        const statementRequests = accounts.map(acc =>
          this.accountsService.getMiniStatement(acc.id).pipe(
            map(items =>
              items.map(item => ({
                ...item,
                accountId: acc.id,
                accountNumber: acc.accountNumber,
                accountType: acc.type,
              }))
            ),
            catchError(() => of([] as MergedTransactionItem[]))
          )
        );

        forkJoin(statementRequests).subscribe({
          next: (results) => {
            const allItems = results.flat();
            // Sort newest first by postedAt
            allItems.sort(
              (a, b) =>
                new Date(b.postedAt).getTime() - new Date(a.postedAt).getTime()
            );
            this.recentActivity.set(allItems.slice(0, 8));
            this.loading.set(false);
          },
          error: () => {
            this.recentActivity.set([]);
            this.loading.set(false);
          },
        });
      },
      error: (err) => {
        this.error.set(
          err.error?.message || err.message || 'Failed to load dashboard data. Please try again.'
        );
        this.loading.set(false);
      },
    });
  }

  openAccountDialog(): void {
    const dialogRef = this.dialog.open(OpenAccountDialogComponent, {
      width: '480px',
      maxWidth: '95vw',
      panelClass: 'cb-dialog-panel',
    });

    dialogRef.afterClosed().subscribe((newAccount: Account | null) => {
      if (newAccount) {
        this.loadDashboardData();
      }
    });
  }
}
