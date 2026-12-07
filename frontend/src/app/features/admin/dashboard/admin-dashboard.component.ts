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
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { StatCardComponent } from '../../../shared/components/stat-card/stat-card.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { AdminService } from '../../../core/api/admin.service';
import { AdminStats, MonthlySummaryItem, TopAccountItem } from '../../../core/api/admin.models';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    PageHeaderComponent,
    StatCardComponent,
    LoadingSkeletonComponent,
    ErrorStateComponent,
    MoneyPipe,
  ],
  template: `
    <app-page-header
      eyebrow="Backoffice Operations"
      title="Admin Dashboard"
      subtitle="Institutional liquidity, customer base, and volume analytics" />

    <div class="admin-dash-wrap">
      @if (loading()) {
        <app-loading-skeleton type="card" [rows]="4" />
      }

      @if (!loading() && error()) {
        <app-error-state
          title="Could not load admin metrics"
          [message]="error()!"
          (retry)="loadData()" />
      }

      @if (!loading() && !error() && stats(); as s) {
        @if (pendingKycCount() > 0) {
          <div class="cb-banner cb-banner--warning kyc-callout" role="status">
            <div style="display:flex; align-items:center; gap:10px;">
              <mat-icon aria-hidden="true">verified_user</mat-icon>
              <div>
                <strong>{{ pendingKycCount() }} Pending KYC Approval{{ pendingKycCount() === 1 ? '' : 's' }}</strong>
                <p>New customer onboarding KYC submissions are waiting for review.</p>
              </div>
            </div>
            <a routerLink="/admin/kyc" class="cb-btn cb-btn--primary cb-btn--sm">Review KYC Queue</a>
          </div>
        }

        <!-- Primary KPI Metrics -->
        <section class="kpi-grid" aria-label="Core Banking Metrics">
          <app-stat-card
            label="Total Customer Balance"
            [value]="s.totalCustomerBalance"
            [isMoney]="true"
            trend="Active customer liabilities"
            [trendPositive]="true" />

          <app-stat-card
            label="Total Customers"
            [value]="s.totalCustomers"
            [isMoney]="false"
            trend="Registered KYC profiles"
            [trendPositive]="true" />

          <app-stat-card
            label="Transactions Today"
            [value]="s.transactionsToday"
            [isMoney]="false"
            [trend]="s.transactionsThisMonth + ' this month'"
            [trendPositive]="true" />

          <app-stat-card
            label="Deposits Today"
            [value]="s.depositsToday"
            [isMoney]="true"
            [trend]="'Withdrawals: ₹' + (s.withdrawalsToday | number:'1.2-2')"
            [trendPositive]="true" />
        </section>

        <!-- Secondary Breakdown Cards -->
        <section class="sub-kpi-grid" aria-label="Account Status Breakdown">
          <div class="sub-kpi-card">
            <span class="sub-kpi-label">Active Accounts</span>
            <span class="sub-kpi-val text-success">{{ s.activeAccounts }}</span>
          </div>
          <div class="sub-kpi-card">
            <span class="sub-kpi-label">Frozen Accounts</span>
            <span class="sub-kpi-val text-warning">{{ s.frozenAccounts }}</span>
          </div>
          <div class="sub-kpi-card">
            <span class="sub-kpi-label">Closed Accounts</span>
            <span class="sub-kpi-val text-muted">{{ s.closedAccounts }}</span>
          </div>
          <div class="sub-kpi-card">
            <span class="sub-kpi-label">Withdrawals Today</span>
            <span class="sub-kpi-val cb-tabular">{{ s.withdrawalsToday | money }}</span>
          </div>
        </section>

        <!-- Analytics Grid: Chart + Top Accounts -->
        <div class="analytics-grid">
          <!-- Monthly Volume Chart -->
          <section class="chart-card" aria-label="Monthly Flow Chart">
            <div class="chart-card__header">
              <div>
                <h2 class="chart-card__title">Monthly Deposit vs Withdrawal Flow</h2>
                <p class="chart-card__subtitle">Aggregated journal volumes (Current Year)</p>
              </div>
              <div class="chart-legend" aria-hidden="true">
                <span class="legend-item"><span class="legend-dot dot-deposit"></span> Deposits</span>
                <span class="legend-item"><span class="legend-dot dot-withdrawal"></span> Withdrawals</span>
              </div>
            </div>

            <div class="chart-body" role="img" aria-label="Bar chart showing monthly deposits vs withdrawals">
              @if (chartBars().length === 0) {
                <div class="chart-empty">No transaction history recorded for this year.</div>
              } @else {
                <div class="bars-container">
                  @for (bar of chartBars(); track bar.month) {
                    <div class="bar-col">
                      <div class="bar-pair">
                        <div
                          class="bar-fill bar-deposit"
                          [style.height.%]="bar.depositPct"
                          [title]="bar.monthName + ' Deposits: ₹' + bar.depositTotal"></div>
                        <div
                          class="bar-fill bar-withdrawal"
                          [style.height.%]="bar.withdrawalPct"
                          [title]="bar.monthName + ' Withdrawals: ₹' + bar.withdrawalTotal"></div>
                      </div>
                      <span class="bar-label">{{ bar.monthName }}</span>
                    </div>
                  }
                </div>
              }
            </div>
          </section>

          <!-- Top Accounts Table -->
          <section class="top-accounts-card" aria-label="Top Transacting Accounts">
            <div class="top-accounts-header">
              <h2 class="chart-card__title">Top Accounts by Volume</h2>
              <a routerLink="/admin/accounts" class="view-all-link">View all accounts &rarr;</a>
            </div>

            @if (topAccounts().length === 0) {
              <p class="empty-note">No account volume data available.</p>
            } @else {
              <div class="table-wrap">
                <table class="cb-table" aria-label="Top Accounts">
                  <thead>
                    <tr>
                      <th scope="col" style="width: 44px">#</th>
                      <th scope="col">Account</th>
                      <th scope="col">Customer</th>
                      <th scope="col" class="text-right">Volume</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (acc of topAccounts(); track acc.accountId) {
                      <tr>
                        <td><span class="rank-badge">{{ acc.rank }}</span></td>
                        <td><code class="ref-code">{{ acc.accountNumber }}</code></td>
                        <td class="cell-truncate">{{ acc.customerName }}</td>
                        <td class="text-right cb-tabular font-500">{{ acc.volume | money }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </section>
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .admin-dash-wrap { padding: var(--cb-space-lg) var(--cb-space-xl); max-width: 1400px; margin: 0 auto; }
    .kyc-callout { margin-bottom: var(--cb-space-lg); justify-content: space-between; align-items: center; }
    .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: var(--cb-space-md); margin-bottom: var(--cb-space-md); }
    .sub-kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: var(--cb-space-md); margin-bottom: var(--cb-space-xl); }
    .sub-kpi-card { background: var(--cb-surface); border: 1px solid var(--cb-border); border-radius: var(--cb-radius-md); padding: var(--cb-space-md); box-shadow: var(--cb-shadow-1); display: flex; flex-direction: column; gap: 4px; }
    .sub-kpi-label { font-size: 12px; font-weight: 500; color: var(--cb-ink-muted); letter-spacing: 0.01em; }
    .sub-kpi-val { font-size: 18px; font-weight: 600; color: var(--cb-ink); }
    .text-success { color: var(--cb-success); }
    .text-warning { color: var(--cb-warning); }
    .text-muted { color: var(--cb-ink-secondary); }
    .analytics-grid { display: grid; grid-template-columns: 3fr 2fr; gap: var(--cb-space-xl); align-items: start; }
    .chart-card, .top-accounts-card { background: var(--cb-surface); border: 1px solid var(--cb-border); border-radius: var(--cb-radius-lg); padding: var(--cb-space-xl); box-shadow: var(--cb-shadow-1); }
    .chart-card__header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: var(--cb-space-lg); flex-wrap: wrap; gap: var(--cb-space-sm); }
    .chart-card__title { font-size: 16px; font-weight: 600; color: var(--cb-ink); margin: 0; }
    .chart-card__subtitle { font-size: 12px; color: var(--cb-ink-secondary); margin: 2px 0 0 0; }
    .chart-legend { display: flex; gap: var(--cb-space-md); font-size: 12px; color: var(--cb-ink-secondary); }
    .legend-item { display: inline-flex; align-items: center; gap: 6px; }
    .legend-dot { width: 10px; height: 10px; border-radius: 2px; }
    .dot-deposit { background: var(--cb-primary); }
    .dot-withdrawal { background: #78A0D5; }
    .chart-body { height: 240px; display: flex; align-items: flex-end; padding-top: var(--cb-space-md); }
    .chart-empty { width: 100%; text-align: center; color: var(--cb-ink-secondary); font-size: 13px; align-self: center; }
    .bars-container { width: 100%; height: 100%; display: flex; justify-content: space-between; align-items: flex-end; gap: 6px; }
    .bar-col { flex: 1; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 6px; }
    .bar-pair { width: 100%; height: calc(100% - 24px); display: flex; align-items: flex-end; justify-content: center; gap: 3px; }
    .bar-fill { width: 45%; max-width: 14px; border-radius: 2px 2px 0 0; transition: height 0.3s var(--cb-ease); min-height: 2px; }
    .bar-deposit { background: var(--cb-primary); }
    .bar-withdrawal { background: #78A0D5; }
    .bar-label { font-size: 11px; color: var(--cb-ink-secondary); }
    .top-accounts-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: var(--cb-space-md); }
    .view-all-link { font-size: 12px; color: var(--cb-primary); text-decoration: none; font-weight: 500; }
    .view-all-link:hover { text-decoration: underline; }
    .table-wrap { overflow-x: auto; }
    .rank-badge { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: var(--cb-radius-full); background: var(--cb-lavender); color: var(--cb-primary); font-size: 11px; font-weight: 600; }
    .ref-code { font-size: 12px; font-family: monospace; background: var(--cb-canvas); padding: 2px 6px; border-radius: var(--cb-radius-xs); border: 1px solid var(--cb-border); }
    .cell-truncate { max-width: 130px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 13px; }
    .text-right { text-align: right; }
    .font-500 { font-weight: 500; }
    .empty-note { font-size: 13px; color: var(--cb-ink-secondary); }
    @media (max-width: 1024px) {
      .analytics-grid { grid-template-columns: 1fr; }
    }
  `],
})
export class AdminDashboardComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly destroyRef = inject(DestroyRef);

  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly stats = signal<AdminStats | null>(null);
  readonly monthlySummary = signal<MonthlySummaryItem[]>([]);
  readonly topAccounts = signal<TopAccountItem[]>([]);
  readonly pendingKycCount = computed(() =>
    typeof this.adminService.pendingKycCount === 'function' ? this.adminService.pendingKycCount() : 0
  );

  readonly chartBars = computed(() => {
    const list = this.monthlySummary();
    if (!list || list.length === 0) return [];
    const maxVal = Math.max(
      ...list.map(i => Math.max(Number(i.depositTotal) || 0, Number(i.withdrawalTotal) || 0)),
      1
    );

    return list.map(item => ({
      month: item.month,
      monthName: MONTH_NAMES[item.month - 1] || `M${item.month}`,
      depositTotal: item.depositTotal,
      withdrawalTotal: item.withdrawalTotal,
      depositPct: Math.max(Math.round(((Number(item.depositTotal) || 0) / maxVal) * 100), 2),
      withdrawalPct: Math.max(Math.round(((Number(item.withdrawalTotal) || 0) / maxVal) * 100), 2),
    }));
  });

  ngOnInit(): void {
    this.loadData();
    if (typeof this.adminService.getPendingKycCount === 'function') {
      this.adminService.getPendingKycCount().subscribe({ error: () => {} });
    }
  }

  loadData(): void {
    this.loading.set(true);
    this.error.set(null);

    forkJoin({
      stats: this.adminService.getStats(),
      monthly: this.adminService.getMonthlySummary(),
      top: this.adminService.getTopAccounts(5),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ stats, monthly, top }) => {
          this.stats.set(stats);
          this.monthlySummary.set(monthly);
          this.topAccounts.set(top);
          this.loading.set(false);
        },
        error: err => {
          this.error.set(err.error?.message || err.message || 'Failed to load admin metrics');
          this.loading.set(false);
        },
      });
  }
}
