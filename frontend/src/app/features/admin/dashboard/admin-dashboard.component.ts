import { Component, ChangeDetectionStrategy, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { StatCardComponent } from '../../../shared/components/stat-card/stat-card.component';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip.component';

interface SystemMetric {
  name: string;
  value: string;
  status: string;
  detail: string;
}

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [
    RouterLink,
    MatButtonModule,
    MatIconModule,
    PageHeaderComponent,
    StatCardComponent,
    StatusChipComponent,
  ],
  template: `
    <app-page-header
      eyebrow="Backoffice Operations"
      title="Admin Dashboard"
      subtitle="System health, ledger integrity, and institutional liquidity (Sample Data Preview)" />

    <!-- Operational KPI Cards -->
    <section class="kpi-grid" aria-label="System Key Performance Indicators">
      <app-stat-card
        label="Total System Deposits"
        [value]="totalDeposits()"
        [isMoney]="true"
        trend="+₹1.2M this month"
        [trendPositive]="true" />

      <app-stat-card
        label="Active Customers"
        [value]="totalCustomers()"
        [isMoney]="false"
        trend="+14 new this week"
        [trendPositive]="true" />

      <app-stat-card
        label="Ledger Invariants"
        value="Balanced"
        [isMoney]="false"
        trend="0 discrepancies"
        [trendPositive]="true" />

      <app-stat-card
        label="Daily Volume"
        [value]="dailyVolume()"
        [isMoney]="true"
        trend="Across 184 transactions"
        [trendPositive]="true" />
    </section>

    <!-- Admin Operational Sections -->
    <div class="admin-content">
      <!-- System Integrity Panel -->
      <section class="admin-card" aria-labelledby="integrity-heading">
        <div class="admin-card__header">
          <div>
            <h2 id="integrity-heading" class="admin-card__title">Ledger & System Health</h2>
            <p class="admin-card__subtitle">Real-time status of critical banking engines</p>
          </div>
          <a mat-button color="primary" routerLink="/admin/reconciliation" class="card-action-btn">
            Reconcile <mat-icon>chevron_right</mat-icon>
          </a>
        </div>

        <div class="metrics-table" role="table" aria-label="System Health Metrics">
          @for (metric of metrics(); track metric.name) {
            <div class="metric-row" role="row">
              <div class="metric-row__name" role="cell">
                <strong>{{ metric.name }}</strong>
                <span>{{ metric.detail }}</span>
              </div>
              <div class="metric-row__value" role="cell">
                <span class="cb-tabular">{{ metric.value }}</span>
              </div>
              <div class="metric-row__status" role="cell">
                <app-status-chip [status]="metric.status" />
              </div>
            </div>
          }
        </div>
      </section>

      <!-- Quick Operational Controls -->
      <section class="admin-card controls-card" aria-labelledby="controls-heading">
        <div class="admin-card__header">
          <div>
            <h2 id="controls-heading" class="admin-card__title">Operational Controls</h2>
            <p class="admin-card__subtitle">Administrative workflows & batch execution</p>
          </div>
        </div>

        <div class="actions-list">
          <article class="action-item">
            <div class="action-item__icon">
              <mat-icon>percent</mat-icon>
            </div>
            <div class="action-item__text">
              <strong>Monthly Interest Calculation</strong>
              <p>Execute Average Daily Balance accruals across active savings accounts</p>
            </div>
            <a mat-flat-button color="primary" routerLink="/admin/interest">
              Run Job
            </a>
          </article>

          <article class="action-item">
            <div class="action-item__icon">
              <mat-icon>policy</mat-icon>
            </div>
            <div class="action-item__text">
              <strong>Security & Audit Log</strong>
              <p>Inspect append-only administrative records and operator action logs</p>
            </div>
            <a mat-stroked-button routerLink="/admin/audit">
              Inspect
            </a>
          </article>

          <article class="action-item">
            <div class="action-item__icon">
              <mat-icon>search</mat-icon>
            </div>
            <div class="action-item__text">
              <strong>Customer Search & KYC</strong>
              <p>Lookup retail accounts, customer KYC profiles, and account states</p>
            </div>
            <a mat-stroked-button routerLink="/admin/customers">
              Search
            </a>
          </article>
        </div>
      </section>
    </div>
  `,
  styles: [`
    :host {
      display: block;
    }

    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: var(--cb-space-lg);
      margin-bottom: var(--cb-space-xxl);
    }

    .admin-content {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--cb-space-xl);

      @media (max-width: 900px) {
        grid-template-columns: 1fr;
      }
    }

    .admin-card {
      background: var(--cb-surface);
      border-radius: var(--cb-radius-md);
      padding: var(--cb-space-xl);
      border: 1px solid var(--cb-border);
      box-shadow: var(--cb-shadow-1);
      display: flex;
      flex-direction: column;
    }

    .admin-card__header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: var(--cb-space-lg);
      padding-bottom: var(--cb-space-sm);
      border-bottom: 1px solid var(--cb-border);
    }

    .admin-card__title {
      font-size: 18px;
      font-weight: 480;
      color: var(--cb-ink);
      line-height: 1.2;
    }

    .admin-card__subtitle {
      font-size: 13px;
      color: var(--cb-ink-secondary);
      margin-top: 2px;
    }

    .card-action-btn {
      font-size: 13px;
      display: inline-flex;
      align-items: center;

      mat-icon {
        font-size: 16px;
        width: 16px;
        height: 16px;
      }
    }

    // Health table
    .metrics-table {
      display: flex;
      flex-direction: column;
      gap: var(--cb-space-sm);
    }

    .metric-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: var(--cb-space-md);
      background: var(--cb-surface-tint);
      border-radius: var(--cb-radius-sm);
      border: 1px solid var(--cb-border);
      gap: var(--cb-space-sm);
    }

    .metric-row__name {
      display: flex;
      flex-direction: column;
      flex: 1;

      strong {
        font-size: 14px;
        font-weight: 480;
        color: var(--cb-ink);
      }

      span {
        font-size: 12px;
        color: var(--cb-ink-secondary);
      }
    }

    .metric-row__value {
      font-size: 14px;
      font-weight: 480;
      color: var(--cb-ink);
    }

    // Controls
    .actions-list {
      display: flex;
      flex-direction: column;
      gap: var(--cb-space-md);
    }

    .action-item {
      display: flex;
      align-items: center;
      gap: var(--cb-space-md);
      padding: var(--cb-space-md);
      background: var(--cb-surface-tint);
      border-radius: var(--cb-radius-sm);
      border: 1px solid var(--cb-border);
    }

    .action-item__icon {
      width: 40px;
      height: 40px;
      border-radius: var(--cb-radius-full);
      background: var(--cb-lavender);
      color: var(--cb-primary);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;

      mat-icon {
        font-size: 20px;
        width: 20px;
        height: 20px;
      }
    }

    .action-item__text {
      flex: 1;
      min-width: 0;

      strong {
        display: block;
        font-size: 14px;
        font-weight: 480;
        color: var(--cb-ink);
      }

      p {
        font-size: 12px;
        color: var(--cb-ink-secondary);
        margin-top: 2px;
      }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDashboardComponent {
  readonly totalDeposits = signal(18450200.00);
  readonly totalCustomers = signal('1,248');
  readonly dailyVolume = signal(842500.00);

  readonly metrics = signal<SystemMetric[]>([
    {
      name: 'Double-Entry Invariant',
      detail: 'Sum of all account balances equals 0.00',
      value: 'OK',
      status: 'ACTIVE',
    },
    {
      name: 'Transaction Ledger Engine',
      detail: 'Append-only ledger entries verified',
      value: '100% Valid',
      status: 'ACTIVE',
    },
    {
      name: 'Monthly Interest Scheduler',
      detail: 'Last run: 2026-11-01 (All accounts credited)',
      value: 'Completed',
      status: 'ACTIVE',
    },
    {
      name: 'Audit Log Immutability',
      detail: 'Trigger enforced — zero deletions or updates',
      value: 'Enforced',
      status: 'ACTIVE',
    },
  ]);
}
