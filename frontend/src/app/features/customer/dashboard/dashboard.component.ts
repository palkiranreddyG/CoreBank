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
          <!-- Asymmetric Top Band: Hero Balance Glass (7 cols) + Decorative Glass Feature Panel (5 cols) -->
          <div class="dash-top-band cb-stagger">
            <section class="cb-card cb-glass-subtle hero-ledger" aria-label="Total liquidity overview">
              <svg class="hero-ledger__wave" viewBox="0 0 640 280" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <linearGradient id="cb-hero-wave" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#3d5f91" stop-opacity="0.10" />
                    <stop offset="55%" stop-color="#1b3a63" stop-opacity="0.18" />
                    <stop offset="100%" stop-color="#dbe5f2" stop-opacity="0.28" />
                  </linearGradient>
                </defs>
                <path d="M-20 190 C 120 120, 280 230, 440 130 C 530 75, 595 50, 660 35 L 660 300 L -20 300 Z" fill="url(#cb-hero-wave)" />
                <path d="M-20 225 C 140 165, 310 125, 480 185 C 560 210, 615 160, 660 130 L 660 300 L -20 300 Z" fill="url(#cb-hero-wave)" opacity="0.65" />
              </svg>

              <div class="hero-ledger__head">
                <div>
                  <span class="cb-eyebrow">Available Balance</span>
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

            <aside class="cb-card cb-glass-subtle promo-glass" aria-label="Verified banking security">
              <div class="promo-glass__copy">
                <span class="cb-eyebrow">Verified Ledger</span>
                <h2 class="promo-glass__title">Protected Transfers &amp; Controls</h2>
                <p class="promo-glass__desc">
                  Recipient name verification and 6-digit MPIN authorization on every transfer.
                </p>
                <a routerLink="/app/security" class="cb-btn cb-btn--primary cb-btn--sm promo-glass__cta">
                  <span>Security</span>
                  <mat-icon aria-hidden="true">arrow_forward</mat-icon>
                </a>
              </div>

              <div class="promo-glass__art" aria-hidden="true">
                <span class="promo-orb promo-orb--lg"></span>
                <span class="promo-orb promo-orb--sm"></span>
                <span class="promo-ring"></span>
                <div class="abstract-card">
                  <span class="abstract-card__mark">CoreBank</span>
                </div>
              </div>
            </aside>
          </div>

          <!-- Asymmetric Bottom Band: Accounts + Quick Actions/Send (5 cols) | Recent Activity + 30d Cashflow (7 cols) -->
          <div class="dash-bottom-band cb-stagger">
            <div class="dash-col-side">
              <section class="cb-card cb-card--interactive" aria-labelledby="accounts-heading">
                <div class="card-header">
                  <div>
                    <h2 id="accounts-heading" class="section-heading">Your Accounts</h2>
                    <p class="cb-hint">Tap an account for full number &amp; mini-statement</p>
                  </div>
                  <a routerLink="/app/accounts" class="cb-btn cb-btn--ghost cb-btn--sm">View all</a>
                </div>

                <div class="accounts-list" role="list">
                  @for (acc of accounts(); track acc.id; let isFirst = $first) {
                    <a
                      class="account-row"
                      [class.account-row--featured]="isFirst && acc.status === 'ACTIVE'"
                      role="listitem"
                      [routerLink]="['/app/accounts', acc.id]">
                      <div class="account-row__left">
                        <span class="account-row__icon" aria-hidden="true">
                          <mat-icon>account_balance</mat-icon>
                        </span>
                        <div>
                          <div class="account-row__top">
                            <span class="account-row__type">{{ acc.type }} Account</span>
                            <app-status-chip [status]="acc.status" />
                          </div>
                          <span class="account-row__num cb-mono">{{ acc.accountNumber | maskedAccount:true }}</span>
                        </div>
                      </div>
                      <app-money [amount]="acc.balance" size="large" [masked]="balanceHidden()" />
                    </a>
                  }
                </div>
              </section>

              <section class="cb-card cb-card--interactive" aria-labelledby="ben-heading">
                <div class="card-header">
                  <div>
                    <h2 id="ben-heading" class="section-heading">Quick Actions</h2>
                    <p class="cb-hint">Direct shortcuts &amp; verified beneficiaries</p>
                  </div>
                  <a routerLink="/app/beneficiaries" class="cb-btn cb-btn--ghost cb-btn--sm">Manage</a>
                </div>

                <div class="quick-tiles" aria-label="Portal shortcuts">
                  <a routerLink="/app/payments" class="quick-tile">
                    <mat-icon aria-hidden="true">send</mat-icon>
                    <span>Send money</span>
                  </a>
                  <a routerLink="/app/beneficiaries" class="quick-tile">
                    <mat-icon aria-hidden="true">group</mat-icon>
                    <span>Beneficiaries</span>
                  </a>
                  <a routerLink="/app/statements" class="quick-tile">
                    <mat-icon aria-hidden="true">description</mat-icon>
                    <span>Statements</span>
                  </a>
                  <a routerLink="/app/security" class="quick-tile">
                    <mat-icon aria-hidden="true">shield</mat-icon>
                    <span>Security</span>
                  </a>
                </div>

                @if (beneficiaries().length === 0) {
                  <p class="cb-hint" style="margin-top: 12px;">No saved beneficiaries yet. Verify any recipient when sending money to save them.</p>
                } @else {
                  <div class="ben-shortcuts">
                    @for (b of beneficiaries().slice(0, 3); track b.id) {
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

            <div class="dash-col-main">
              <section class="cb-card cb-card--interactive" aria-labelledby="activity-heading">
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

              <section class="cb-card cb-glass-strong cashflow-card" aria-label="30-day cashflow summary">
                <svg class="cashflow-card__wave" viewBox="0 0 560 180" preserveAspectRatio="none" aria-hidden="true">
                  <path d="M-20 130 C 110 85, 240 165, 380 95 C 460 55, 520 45, 580 35 L 580 200 L -20 200 Z" fill="rgba(219, 229, 242, 0.10)" />
                  <path d="M-20 155 C 150 115, 310 90, 440 135 C 510 155, 550 120, 580 100 L 580 200 L -20 200 Z" fill="rgba(61, 95, 145, 0.16)" />
                </svg>

                <div class="cashflow-card__inner">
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
                          <span class="cb-credit cb-tabular cb-display">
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
                          <span class="cb-debit cb-tabular cb-display">
                            −<app-money [amount]="cashflow30d().outflow" [masked]="balanceHidden()" />
                          </span>
                        </div>
                        <div class="cashflow-track">
                          <div class="cashflow-fill cashflow-fill--out" [style.width.%]="outflowBarPct()"></div>
                        </div>
                      </div>
                    </div>
                  }
                </div>
              </section>
            </div>
          </div>
        }
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .header-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .dashboard-skeleton { display: flex; flex-direction: column; gap: var(--cb-space-md); }
    .disabled-link { opacity: 0.5; pointer-events: none; }
    .section-heading { font-family: var(--cb-font-display); font-size: 22px; font-weight: 500; line-height: 1.2; letter-spacing: -0.015em; color: var(--cb-ink); }
    .card-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: var(--cb-space-md); padding-bottom: 12px; border-bottom: 1px solid var(--cb-border); }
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
