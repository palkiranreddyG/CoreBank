import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  computed,
  OnInit,
} from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { MoneyComponent } from '../../../shared/components/money/money.component';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip.component';
import { MaskedAccountPipe } from '../../../shared/pipes/masked-account.pipe';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { BalanceVisibilityService } from '../../../shared/services/balance-visibility.service';
import { isCreditDirection } from '../../../shared/utils/money.utils';
import {
  AccountsService,
  CustomersService,
  BeneficiariesService,
  SecurityService,
  NotificationsApiService,
  Account,
  CustomerProfile,
  MergedTransactionItem,
  Beneficiary,
} from '../../../core/api';
import { NotificationService, ApiError } from '../../../core';
import { OpenAccountDialogComponent } from '../accounts/open-account-dialog.component';
import { OnboardingTrackerComponent } from '../onboarding/onboarding-tracker.component';

@Component({
  selector: 'app-customer-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    DatePipe,
    RouterLink,
    MatIconModule,
    MatDialogModule,
    PageHeaderComponent,
    MoneyComponent,
    StatusChipComponent,
    MaskedAccountPipe,
    LoadingSkeletonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    OnboardingTrackerComponent,
  ],
  template: `
    <div class="customer-dashboard cb-page-enter">
      @if (loading()) {
        <app-page-header
          eyebrow="Overview"
          title="Dashboard"
          subtitle="Loading your accounts, balances, and recent ledger activity…" />
        <div class="dashboard-skeleton">
          <app-loading-skeleton type="card" [rows]="2" />
          <app-loading-skeleton type="table" [rows]="4" />
        </div>
      } @else if (error()) {
        <app-page-header eyebrow="Overview" title="Dashboard" />
        <app-error-state
          title="Unable to Load Dashboard"
          [message]="error()!"
          [showRetry]="true"
          (retry)="loadDashboardData()" />
      } @else {
        <app-page-header
          eyebrow="Personal Ledger"
          [title]="greetingText()"
          subtitle="Balances, verified transfers, and 30-day cashflow across your accounts">
          <div actions class="header-actions">
            <button
              type="button"
              class="cb-btn cb-btn--primary"
              [disabled]="!isKycApproved()"
              (click)="goToSendMoney()"
              [attr.title]="!isKycApproved() ? 'Complete KYC approval to unlock transfers' : 'Send money'">
              <mat-icon aria-hidden="true">send</mat-icon>
              <span>Send money</span>
            </button>
          </div>
        </app-page-header>

        @if (!isKycApproved()) {
          <app-onboarding-tracker
            [profile]="profile()"
            [accounts]="accounts()"
            [mpinSet]="mpinSet()"
            (updated)="loadDashboardData()" />
        } @else if (mpinSet() === false) {
          <div class="cb-banner cb-banner--info" role="status" style="margin-bottom: var(--cb-space-lg); justify-content: space-between; align-items: center;">
            <div style="display:flex; align-items:center; gap:10px;">
              <mat-icon aria-hidden="true">pin</mat-icon>
              <div>
                <strong>Configure your 6-digit Transaction MPIN</strong>
                <p>Set up an MPIN in Security Settings to authorize transfers.</p>
              </div>
            </div>
            <a routerLink="/app/security" class="cb-btn cb-btn--primary cb-btn--sm">Set MPIN</a>
          </div>
        }

        @if (!isKycApproved()) {
          <div class="cb-banner cb-banner--warning" role="status">
            <mat-icon aria-hidden="true">lock</mat-icon>
            <div>
              <strong>Transfers and account opening are locked</strong>
              <p>Complete the simulated onboarding steps above and await KYC approval to unlock transfers and new accounts.</p>
            </div>
          </div>
        }

        @if (accounts().length === 0) {
          <app-empty-state
            icon="account_balance"
            title="Open your first account"
            [description]="isKycApproved()
              ? 'Open a Savings or Current account to begin sending and receiving funds.'
              : 'Your first Savings account will open automatically once your simulated KYC is approved.'"
            [actionLabel]="isKycApproved() ? 'Open Account' : ''"
            (action)="openAccountDialog()" />
        } @else {
          <!-- Asymmetric Top Band: Hero Balance (7 cols) + 30-Day Cashflow (5 cols) -->
          <div class="dash-top-band cb-stagger">
            <section class="cb-card cb-glass-subtle hero-ledger" aria-label="Total liquidity overview">
              <div class="hero-ledger__head">
                <div>
                  <span class="cb-eyebrow">Total Available Balance</span>
                  <div class="hero-ledger__amount">
                    <app-money [amount]="totalBalance()" size="hero" [masked]="balanceHidden()" />
                  </div>
                  <p class="hero-ledger__meta">
                    Across {{ nonClosedCount() }} non-closed account{{ nonClosedCount() === 1 ? '' : 's' }} · {{ activeCount() }} active
                  </p>
                </div>
                <span class="cb-eyebrow hero-ledger__currency">INR</span>
              </div>

              <div class="quick-actions-bar" aria-label="Quick actions">
                <a
                  routerLink="/app/payments"
                  class="cb-btn cb-btn--primary"
                  [class.disabled-link]="!isKycApproved()"
                  [attr.aria-disabled]="!isKycApproved()"
                  (click)="!isKycApproved() && $event.preventDefault()">
                  <mat-icon aria-hidden="true">send</mat-icon>
                  <span>Send money</span>
                </a>
                <a routerLink="/app/statements" class="cb-btn cb-btn--secondary">
                  <mat-icon aria-hidden="true">description</mat-icon>
                  <span>Statements</span>
                </a>
                <a routerLink="/app/beneficiaries" class="cb-btn cb-btn--secondary">
                  <mat-icon aria-hidden="true">group</mat-icon>
                  <span>Beneficiaries</span>
                </a>
                @if (isKycApproved()) {
                  <button type="button" class="cb-btn cb-btn--subtle" (click)="openAccountDialog()">
                    <mat-icon aria-hidden="true">add</mat-icon>
                    <span>Open account</span>
                  </button>
                }
              </div>
            </section>

            <section class="cb-card cb-glass-strong cashflow-card" aria-label="30-day cashflow summary">
              <div class="cashflow-card__head">
                <div>
                  <span class="cb-eyebrow">Last 30 Days</span>
                  <h2 class="section-heading">Inflow &amp; Outflow</h2>
                </div>
                @if (unreadCount() > 0) {
                  <a routerLink="/app/notifications" class="unread-pill">
                    <mat-icon aria-hidden="true">notifications_active</mat-icon>
                    <span>{{ unreadCount() }} unread</span>
                  </a>
                }
              </div>

              @if (cashflow30d().inflow === 0 && cashflow30d().outflow === 0) {
                <p class="cb-hint" style="margin-top: 12px;">
                  No posted credits or debits in the last 30 days.
                </p>
              } @else {
                <div class="cashflow-bars">
                  <div class="cashflow-row">
                    <div class="cashflow-row__labels">
                      <span>Inflow</span>
                      <span class="cb-credit cb-tabular">
                        +<app-money [amount]="cashflow30d().inflow" [masked]="balanceHidden()" />
                      </span>
                    </div>
                    <div class="cashflow-track">
                      <div class="cashflow-fill cashflow-fill--in" [style.width.%]="inflowBarPct()"></div>
                    </div>
                  </div>

                  <div class="cashflow-row">
                    <div class="cashflow-row__labels">
                      <span>Outflow</span>
                      <span class="cb-debit cb-tabular">
                        −<app-money [amount]="cashflow30d().outflow" [masked]="balanceHidden()" />
                      </span>
                    </div>
                    <div class="cashflow-track">
                      <div class="cashflow-fill cashflow-fill--out" [style.width.%]="outflowBarPct()"></div>
                    </div>
                  </div>
                </div>
              }
            </section>
          </div>

          <!-- Asymmetric Bottom Band: Accounts + Beneficiaries (5 cols) | Recent Activity (7 cols) -->
          <div class="dash-bottom-band cb-stagger">
            <div class="dash-col-side">
              <section class="cb-card" aria-labelledby="accounts-heading">
                <div class="card-header">
                  <div>
                    <h2 id="accounts-heading" class="section-heading">Your Accounts</h2>
                    <p class="cb-hint">Tap an account for full number &amp; mini-statement</p>
                  </div>
                  <a routerLink="/app/accounts" class="cb-btn cb-btn--ghost cb-btn--sm">View all</a>
                </div>

                <div class="accounts-list" role="list">
                  @for (acc of accounts(); track acc.id) {
                    <a
                      class="account-row"
                      role="listitem"
                      [routerLink]="['/app/accounts', acc.id]">
                      <div>
                        <div class="account-row__top">
                          <span class="account-row__type">{{ acc.type }} Account</span>
                          <app-status-chip [status]="acc.status" />
                        </div>
                        <span class="account-row__num cb-mono">{{ acc.accountNumber | maskedAccount:true }}</span>
                      </div>
                      <app-money [amount]="acc.balance" size="large" [masked]="balanceHidden()" />
                    </a>
                  }
                </div>
              </section>

              <section class="cb-card" aria-labelledby="ben-heading">
                <div class="card-header">
                  <div>
                    <h2 id="ben-heading" class="section-heading">Quick Send</h2>
                    <p class="cb-hint">Verified beneficiaries</p>
                  </div>
                  <a routerLink="/app/beneficiaries" class="cb-btn cb-btn--ghost cb-btn--sm">Manage</a>
                </div>

                @if (beneficiaries().length === 0) {
                  <p class="cb-hint">No saved beneficiaries yet. Verify any recipient when sending money to save them.</p>
                } @else {
                  <div class="ben-shortcuts">
                    @for (b of beneficiaries().slice(0, 4); track b.id) {
                      <div class="ben-chip-row">
                        <div class="ben-chip-row__info">
                          <strong>{{ b.nickname }}</strong>
                          <span class="cb-hint cb-mono">{{ b.registeredName }} · {{ b.maskedAccountNumber }}</span>
                        </div>
                        <button
                          type="button"
                          class="cb-btn cb-btn--secondary cb-btn--sm"
                          [disabled]="!isKycApproved() || preparingBenId() === b.id"
                          (click)="quickSend(b)">
                          {{ preparingBenId() === b.id ? 'Opening…' : 'Send' }}
                        </button>
                      </div>
                    }
                  </div>
                }
              </section>
            </div>

            <section class="cb-card" aria-labelledby="activity-heading">
              <div class="card-header">
                <div>
                  <h2 id="activity-heading" class="section-heading">Recent Activity</h2>
                  <p class="cb-hint">Latest verified ledger postings</p>
                </div>
                <a routerLink="/app/history" class="cb-btn cb-btn--ghost cb-btn--sm">Full history</a>
              </div>

              @if (recentActivity().length === 0) {
                <app-empty-state
                  icon="receipt_long"
                  title="No transactions yet"
                  description="Recent transfers and ledger entries across your accounts will appear here." />
              } @else {
                <div class="transactions-list" role="list">
                  @for (tx of recentActivity(); track tx.transactionId) {
                    @let credit = isCredit(tx.direction);
                    <div class="tx-item" role="listitem">
                      <div
                        class="tx-item__icon"
                        [class.tx-item__icon--cr]="credit"
                        [class.tx-item__icon--dr]="!credit">
                        <mat-icon aria-hidden="true">{{ credit ? 'south_west' : 'north_east' }}</mat-icon>
                      </div>

                      <div class="tx-item__info">
                        <div class="tx-item__headline">
                          <span class="tx-item__desc">{{ tx.description || tx.type }}</span>
                          <span
                            class="tx-direction-tag"
                            [class.tx-direction-tag--cr]="credit"
                            [class.tx-direction-tag--dr]="!credit">
                            {{ credit ? 'CR' : 'DR' }}
                          </span>
                        </div>
                        <div class="tx-item__subline cb-tabular">
                          <span>{{ tx.postedAt | date:'mediumDate' }}</span>
                          @if (tx.accountType) {
                            <span> · {{ tx.accountType }}</span>
                          }
                          @if (tx.reference) {
                            <span> · <code class="cb-mono">{{ tx.reference }}</code></span>
                          }
                        </div>
                      </div>

                      <div
                        class="tx-item__amount cb-tabular"
                        [class.tx-item__amount--cr]="credit"
                        [class.tx-item__amount--dr]="!credit">
                        <span>{{ credit ? '+' : '−' }}</span>
                        <app-money [amount]="tx.amount" />
                      </div>
                    </div>
                  }
                </div>
              }
            </section>
          </div>
        }
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .header-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .dashboard-skeleton { display: flex; flex-direction: column; gap: var(--cb-space-md); }
    .dash-top-band {
      display: grid;
      grid-template-columns: 7fr 5fr;
      gap: var(--cb-space-lg);
      margin-bottom: var(--cb-space-lg);
      @media (max-width: 900px) { grid-template-columns: 1fr; }
    }
    .dash-bottom-band {
      display: grid;
      grid-template-columns: 5fr 7fr;
      gap: var(--cb-space-lg);
      align-items: start;
      @media (max-width: 960px) { grid-template-columns: 1fr; }
    }
    .dash-col-side { display: flex; flex-direction: column; gap: var(--cb-space-lg); }
    .hero-ledger {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: var(--cb-space-lg);
      &__head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
      &__amount { margin: 8px 0 4px; color: var(--cb-ink); }
      &__meta { font-size: 13px; color: var(--cb-ink-secondary); }
      &__currency {
        padding: 4px 10px;
        background: rgba(255, 255, 255, 0.72);
        border: 1px solid var(--cb-border);
        border-radius: var(--cb-radius-xs);
        color: var(--cb-ink-secondary);
      }
    }
    .quick-actions-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding-top: var(--cb-space-md);
      border-top: 1px solid var(--cb-border);

      .cb-btn {
        padding: 0 12px;
        font-size: 13.5px;
      }

      .cb-btn--secondary {
        background: rgba(255, 255, 255, 0.86);
      }
    }
    .disabled-link { opacity: 0.5; pointer-events: none; }
    .section-heading { font-family: var(--cb-font-display); font-size: 20px; font-weight: 500; color: var(--cb-ink); }
    .card-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: var(--cb-space-md); padding-bottom: 12px; border-bottom: 1px solid var(--cb-border); }
    .cashflow-card {
      display: flex;
      flex-direction: column;
      justify-content: space-between;

      .section-heading { color: #FFFFFF; }
      .cashflow-row__labels { color: var(--cb-on-glass-strong); }
    }
    .cashflow-card__head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: var(--cb-space-md); }
    .unread-pill {
      display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600;
      padding: 4px 12px; border-radius: var(--cb-radius-full);
      background: rgba(255, 255, 255, 0.14);
      border: 1px solid rgba(255, 255, 255, 0.24);
      color: #FFFFFF; text-decoration: none;
      transition: background-color var(--cb-transition);
      &:hover { background: rgba(255, 255, 255, 0.22); }
      mat-icon { font-size: 16px; width: 16px; height: 16px; }
    }
    .cashflow-bars { display: flex; flex-direction: column; gap: 16px; }
    .cashflow-row__labels { display: flex; justify-content: space-between; font-size: 13.5px; margin-bottom: 8px; }
    .cashflow-track { height: 8px; background: rgba(255, 255, 255, 0.14); border-radius: var(--cb-radius-full); overflow: hidden; }
    .cashflow-fill { height: 100%; border-radius: var(--cb-radius-full); transition: width var(--cb-transition-med); }
    .cashflow-fill--in { background: #34D399; }
    .cashflow-fill--out { background: #93C5FD; }
    .accounts-list { display: flex; flex-direction: column; gap: 12px; }
    .account-row {
      display: flex; justify-content: space-between; align-items: center; gap: 12px;
      padding: 12px 16px; border-radius: var(--cb-radius-sm);
      background: var(--cb-surface-tint); border: 1px solid var(--cb-border);
      text-decoration: none; color: inherit; transition: border-color var(--cb-transition), background-color var(--cb-transition);
      &:hover { border-color: var(--cb-primary); background: var(--cb-surface-subtle); }
      &__top { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
      &__type { font-size: 14px; font-weight: 600; color: var(--cb-ink); }
      &__num { font-size: 12.5px; color: var(--cb-ink-secondary); }
    }
    .ben-shortcuts { display: flex; flex-direction: column; gap: 12px; }
    .ben-chip-row {
      display: flex; justify-content: space-between; align-items: center; gap: 12px;
      padding-bottom: 12px; border-bottom: 1px solid var(--cb-border);
      &:last-child { border-bottom: none; padding-bottom: 0; }
      &__info { display: flex; flex-direction: column; min-width: 0; strong { font-size: 13.5px; color: var(--cb-ink); } }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerDashboardComponent implements OnInit {
  private readonly accountsService = inject(AccountsService);
  private readonly customersService = inject(CustomersService);
  private readonly beneficiariesService = inject(BeneficiariesService);
  private readonly securityService = inject(SecurityService);
  private readonly notificationsApi = inject(NotificationsApiService);
  private readonly visibility = inject(BalanceVisibilityService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);

  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly profile = signal<CustomerProfile | null>(null);
  readonly accounts = signal<Account[]>([]);
  readonly recentActivity = signal<MergedTransactionItem[]>([]);
  readonly beneficiaries = signal<Beneficiary[]>([]);
  readonly mpinSet = signal<boolean | null>(null);
  readonly preparingBenId = signal<number | null>(null);
  readonly cashflow30d = signal<{ inflow: number; outflow: number }>({ inflow: 0, outflow: 0 });

  readonly balanceHidden = this.visibility.hidden;
  readonly unreadCount = this.notificationsApi.unreadCount;

  readonly isKycApproved = computed(() => {
    const s = (this.profile()?.status ?? '').toUpperCase();
    return s === 'KYC_APPROVED' || s === 'ACTIVE' || (!s && this.accounts().length > 0);
  });

  readonly greetingText = computed(() => {
    const name = this.profile()?.fullName;
    return name ? `Welcome back, ${name}` : 'Welcome back';
  });

  readonly totalBalance = computed(() =>
    this.accounts()
      .filter(acc => acc.status !== 'CLOSED')
      .reduce((sum, acc) => sum + (Number(acc.balance) || 0), 0)
  );

  readonly nonClosedCount = computed(
    () => this.accounts().filter(acc => acc.status !== 'CLOSED').length
  );

  readonly activeCount = computed(
    () => this.accounts().filter(acc => acc.status === 'ACTIVE').length
  );

  readonly inflowBarPct = computed(() => {
    const { inflow, outflow } = this.cashflow30d();
    const max = Math.max(inflow, outflow, 1);
    return Math.round((inflow / max) * 100);
  });

  readonly outflowBarPct = computed(() => {
    const { inflow, outflow } = this.cashflow30d();
    const max = Math.max(inflow, outflow, 1);
    return Math.round((outflow / max) * 100);
  });

  isCredit(direction: string): boolean {
    return isCreditDirection(direction);
  }

  ngOnInit(): void {
    this.loadDashboardData();
  }

  loadDashboardData(): void {
    this.loading.set(true);
    this.error.set(null);

    forkJoin({
      profile: this.customersService.getProfile().pipe(catchError(() => of(null))),
      accounts: this.accountsService.getAccounts(),
      beneficiaries: this.beneficiariesService.list().pipe(catchError(() => of([] as Beneficiary[]))),
      mpinStatus: this.securityService.getMpinStatus().pipe(catchError(() => of(null))),
    }).subscribe({
      next: ({ profile, accounts, beneficiaries, mpinStatus }) => {
        this.profile.set(profile);
        this.accounts.set(accounts);
        this.beneficiaries.set(beneficiaries);
        this.mpinSet.set(mpinStatus ? mpinStatus.mpinSet : null);
        this.notificationsApi.refreshUnreadCount().subscribe({ error: () => { } });

        if (accounts.length === 0) {
          this.recentActivity.set([]);
          this.cashflow30d.set({ inflow: 0, outflow: 0 });
          this.loading.set(false);
          return;
        }

        const today = new Date();
        const fromDate = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
        const toStr = today.toISOString().slice(0, 10);
        const fromStr = fromDate.toISOString().slice(0, 10);

        const miniReqs = accounts.map(acc =>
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

        const flowReqs = accounts
          .filter(a => a.status !== 'CLOSED')
          .map(acc =>
            this.accountsService
              .getTransactions(acc.id, { from: fromStr, to: toStr, size: 100, page: 0 })
              .pipe(catchError(() => of(null)))
          );

        forkJoin({
          mini: forkJoin(miniReqs),
          flow: flowReqs.length ? forkJoin(flowReqs) : of([]),
        }).subscribe({
          next: ({ mini, flow }) => {
            const allItems = mini.flat();
            allItems.sort(
              (a, b) => new Date(b.postedAt).getTime() - new Date(a.postedAt).getTime()
            );
            this.recentActivity.set(allItems.slice(0, 8));

            let inflow = 0;
            let outflow = 0;
            for (const page of flow) {
              const items = page?.content ?? page?.items ?? page?.transactions ?? [];
              for (const tx of items) {
                if (isCreditDirection(tx.direction)) {
                  inflow += Number(tx.amount) || 0;
                } else {
                  outflow += Number(tx.amount) || 0;
                }
              }
            }
            this.cashflow30d.set({ inflow, outflow });
            this.loading.set(false);
          },
          error: () => {
            this.recentActivity.set([]);
            this.loading.set(false);
          },
        });
      },
      error: (err: ApiError) => {
        this.error.set(err?.message || 'Failed to load dashboard data. Please try again.');
        this.loading.set(false);
      },
    });
  }

  goToSendMoney(): void {
    this.router.navigate(['/app/payments']);
  }

  quickSend(ben: Beneficiary): void {
    this.preparingBenId.set(ben.id);
    this.beneficiariesService.prepareTransfer(ben.id).subscribe({
      next: prep => {
        this.preparingBenId.set(null);
        this.router.navigate(['/app/payments'], {
          state: { quickSend: prep },
        });
      },
      error: (err: ApiError) => {
        this.preparingBenId.set(null);
        this.notification.error(err?.message || 'Recipient is currently unavailable for transfer.');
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
