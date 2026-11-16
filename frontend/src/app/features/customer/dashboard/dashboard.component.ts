import { Component, ChangeDetectionStrategy, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { StatCardComponent } from '../../../shared/components/stat-card/stat-card.component';
import { MoneyComponent } from '../../../shared/components/money/money.component';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip.component';
import { MaskedAccountPipe } from '../../../shared/pipes/masked-account.pipe';

interface MockAccount {
  id: number;
  accountNumber: string;
  type: string;
  balance: number;
  status: string;
}

interface MockTransaction {
  id: string;
  type: string;
  description: string;
  date: string;
  amount: number;
  direction: 'CR' | 'DR';
  status: string;
}

@Component({
  selector: 'app-customer-dashboard',
  standalone: true,
  imports: [
    RouterLink,
    MatButtonModule,
    MatIconModule,
    PageHeaderComponent,
    StatCardComponent,
    MoneyComponent,
    StatusChipComponent,
    MaskedAccountPipe,
  ],
  template: `
    <app-page-header
      eyebrow="Customer Portal"
      title="Dashboard"
      subtitle="Overview of your accounts, liquidity, and recent activity (Sample Data Preview)" />

    <!-- KPI Cards Grid -->
    <section class="kpi-grid" aria-label="Key account metrics">
      <app-stat-card
        label="Total Available Balance"
        [value]="totalBalance()"
        [isMoney]="true"
        trend="+4.2% vs last month"
        [trendPositive]="true" />

      <app-stat-card
        label="Primary Savings"
        [value]="primarySavingsBalance()"
        [isMoney]="true"
        trend="3.50% p.a. interest"
        [trendPositive]="true" />

      <app-stat-card
        label="Active Accounts"
        [value]="accounts().length"
        [isMoney]="false"
        trend="All accounts active"
        [trendPositive]="true" />
    </section>

    <!-- Main Content Layout: Accounts + Recent Transactions -->
    <div class="dashboard-content">
      <!-- Accounts Column -->
      <section class="dashboard-card accounts-card" aria-labelledby="accounts-heading">
        <div class="dashboard-card__header">
          <div>
            <h2 id="accounts-heading" class="dashboard-card__title">Your Accounts</h2>
            <p class="dashboard-card__subtitle">Active checking and savings accounts</p>
          </div>
          <a mat-button color="primary" routerLink="/app/accounts" class="view-all-link">
            View All <mat-icon>chevron_right</mat-icon>
          </a>
        </div>

        <div class="accounts-list">
          @for (acc of accounts(); track acc.id) {
            <article class="account-item">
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

        <div class="quick-actions">
          <a mat-flat-button color="primary" routerLink="/app/payments">
            <mat-icon>send</mat-icon> Send Transfer
          </a>
          <a mat-stroked-button routerLink="/app/statements">
            <mat-icon>receipt</mat-icon> Statements
          </a>
        </div>
      </section>

      <!-- Transactions Column -->
      <section class="dashboard-card transactions-card" aria-labelledby="activity-heading">
        <div class="dashboard-card__header">
          <div>
            <h2 id="activity-heading" class="dashboard-card__title">Recent Activity</h2>
            <p class="dashboard-card__subtitle">Latest ledger-verified transactions</p>
          </div>
          <a mat-button color="primary" routerLink="/app/history" class="view-all-link">
            History <mat-icon>chevron_right</mat-icon>
          </a>
        </div>

        <div class="transactions-list">
          @for (tx of transactions(); track tx.id) {
            <div class="tx-item">
              <div class="tx-item__icon" [class.tx-item__icon--cr]="tx.direction === 'CR'" [class.tx-item__icon--dr]="tx.direction === 'DR'">
                <mat-icon>{{ tx.direction === 'CR' ? 'arrow_downward' : 'arrow_upward' }}</mat-icon>
              </div>
              <div class="tx-item__info">
                <span class="tx-item__desc">{{ tx.description }}</span>
                <span class="tx-item__date">{{ tx.date }}</span>
              </div>
              <div class="tx-item__amount" [class.tx-item__amount--cr]="tx.direction === 'CR'">
                <span>{{ tx.direction === 'CR' ? '+' : '-' }}</span>
                <app-money [amount]="tx.amount" />
              </div>
            </div>
          }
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
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: var(--cb-space-lg);
      margin-bottom: var(--cb-space-xxl);
    }

    .dashboard-content {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--cb-space-xl);

      @media (max-width: 900px) {
        grid-template-columns: 1fr;
      }
    }

    .dashboard-card {
      background: var(--cb-surface);
      border-radius: var(--cb-radius-md);
      padding: var(--cb-space-xl);
      border: 1px solid var(--cb-border);
      box-shadow: var(--cb-shadow-1);
      display: flex;
      flex-direction: column;
    }

    .dashboard-card__header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: var(--cb-space-lg);
      padding-bottom: var(--cb-space-sm);
      border-bottom: 1px solid var(--cb-border);
    }

    .dashboard-card__title {
      font-size: 18px;
      font-weight: 480;
      color: var(--cb-ink);
      line-height: 1.2;
    }

    .dashboard-card__subtitle {
      font-size: 13px;
      color: var(--cb-ink-secondary);
      margin-top: 2px;
    }

    .view-all-link {
      font-size: 13px;
      display: inline-flex;
      align-items: center;

      mat-icon {
        font-size: 16px;
        width: 16px;
        height: 16px;
      }
    }

    // Accounts
    .accounts-list {
      display: flex;
      flex-direction: column;
      gap: var(--cb-space-md);
      margin-bottom: var(--cb-space-xl);
    }

    .account-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: var(--cb-space-md);
      background: var(--cb-surface-tint);
      border-radius: var(--cb-radius-sm);
      border: 1px solid var(--cb-border);
    }

    .account-item__title-row {
      display: flex;
      align-items: center;
      gap: var(--cb-space-sm);
      margin-bottom: 4px;
    }

    .account-item__type {
      font-size: 14px;
      font-weight: 480;
      color: var(--cb-ink);
    }

    .account-item__num {
      font-size: 13px;
      color: var(--cb-ink-secondary);
      font-family: inherit;
    }

    .quick-actions {
      margin-top: auto;
      display: flex;
      gap: var(--cb-space-md);
      flex-wrap: wrap;

      a mat-icon {
        margin-right: 4px;
      }
    }

    // Transactions
    .transactions-list {
      display: flex;
      flex-direction: column;
      gap: var(--cb-space-sm);
    }

    .tx-item {
      display: flex;
      align-items: center;
      gap: var(--cb-space-md);
      padding: var(--cb-space-sm) 0;
      border-bottom: 1px solid var(--cb-border);

      &:last-child {
        border-bottom: none;
      }
    }

    .tx-item__icon {
      width: 36px;
      height: 36px;
      border-radius: var(--cb-radius-full);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;

      mat-icon {
        font-size: 18px;
        width: 18px;
        height: 18px;
      }

      &--cr {
        background: var(--cb-success-bg);
        color: var(--cb-success);
      }

      &--dr {
        background: var(--cb-lavender);
        color: var(--cb-primary);
      }
    }

    .tx-item__info {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .tx-item__desc {
      font-size: 14px;
      font-weight: 480;
      color: var(--cb-ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .tx-item__date {
      font-size: 12px;
      color: var(--cb-ink-secondary);
    }

    .tx-item__amount {
      font-size: 14px;
      font-weight: 480;
      color: var(--cb-ink);
      white-space: nowrap;

      &--cr {
        color: var(--cb-success);
      }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerDashboardComponent {
  readonly totalBalance = signal(142500.50);
  readonly primarySavingsBalance = signal(112500.50);

  readonly accounts = signal<MockAccount[]>([
    {
      id: 1,
      accountNumber: '100000000015',
      type: 'Savings',
      balance: 112500.50,
      status: 'ACTIVE',
    },
    {
      id: 2,
      accountNumber: '100000000023',
      type: 'Current',
      balance: 30000.00,
      status: 'ACTIVE',
    },
  ]);

  readonly transactions = signal<MockTransaction[]>([
    {
      id: 'tx-1',
      type: 'TRANSFER',
      description: 'Transfer to Priya Sharma',
      date: 'Today, 2:15 PM',
      amount: 5000.00,
      direction: 'DR',
      status: 'ACTIVE',
    },
    {
      id: 'tx-2',
      type: 'DEPOSIT',
      description: 'Cash Deposit at Branch',
      date: 'Yesterday, 10:30 AM',
      amount: 25000.00,
      direction: 'CR',
      status: 'ACTIVE',
    },
    {
      id: 'tx-3',
      type: 'INTEREST',
      description: 'Monthly Savings Interest Credit',
      date: '01 Nov, 02:00 AM',
      amount: 328.50,
      direction: 'CR',
      status: 'ACTIVE',
    },
  ]);
}
