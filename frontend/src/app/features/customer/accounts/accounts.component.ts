import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  OnInit,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { MoneyComponent } from '../../../shared/components/money/money.component';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip.component';
import { MaskedAccountPipe } from '../../../shared/pipes/masked-account.pipe';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { NotificationService } from '../../../core/services/notification.service';
import { AccountsService, Account } from '../../../core/api';
import { OpenAccountDialogComponent } from './open-account-dialog.component';

@Component({
  selector: 'app-customer-accounts',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatDialogModule,
    PageHeaderComponent,
    MoneyComponent,
    StatusChipComponent,
    MaskedAccountPipe,
    LoadingSkeletonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
  ],
  template: `
    <div class="accounts-page">
      <div class="page-top-bar">
        <app-page-header
          eyebrow="Customer Portal"
          title="Accounts"
          subtitle="View and manage your active, savings, and operational accounts" />

        <div class="page-top-bar__actions">
          <button
            mat-flat-button
            color="primary"
            class="open-account-btn"
            (click)="openAccountDialog()"
            aria-label="Open a new bank account">
            <mat-icon>add</mat-icon>
            <span>Open Account</span>
          </button>
        </div>
      </div>

      <!-- Main Content / States -->
      @if (loading()) {
        <div class="accounts-skeleton-grid" aria-label="Loading accounts">
          <app-loading-skeleton type="card" [rows]="3" />
        </div>
      } @else if (error()) {
        <app-error-state
          title="Accounts Unavailable"
          [message]="error()!"
          [showRetry]="true"
          (retry)="loadAccounts()" />
      } @else if (accounts().length === 0) {
        <app-empty-state
          icon="account_balance"
          title="No accounts yet"
          description="Open your first savings or current account to start transacting and managing funds."
          actionLabel="Open Account"
          (action)="openAccountDialog()" />
      } @else {
        <div class="accounts-grid" role="list" aria-label="Customer accounts list">
          @for (acc of accounts(); track acc.id) {
            <article
              class="account-card"
              role="listitem"
              [class.account-card--frozen]="acc.status === 'FROZEN'"
              [class.account-card--closed]="acc.status === 'CLOSED'">
              <div class="account-card__top">
                <div class="account-card__info">
                  <span class="account-card__type">{{ acc.type }} Account</span>
                  <span class="account-card__number cb-tabular">{{ acc.accountNumber | maskedAccount:true }}</span>
                </div>
                <div class="account-card__status">
                  <app-status-chip [status]="acc.status" />
                </div>
              </div>

              @if (acc.status === 'FROZEN') {
                <div class="account-card__status-notice account-card__status-notice--frozen" role="alert">
                  <mat-icon>lock</mat-icon>
                  <span>Frozen: Contact support</span>
                </div>
              } @else if (acc.status === 'CLOSED') {
                <div class="account-card__status-notice account-card__status-notice--closed" role="status">
                  <mat-icon>block</mat-icon>
                  <span>Closed: Read-only</span>
                </div>
              }

              <div class="account-card__balance-block">
                <span class="account-card__balance-label">Balance</span>
                <div class="account-card__balance-value">
                  <app-money [amount]="acc.balance" size="large" />
                </div>
              </div>

              <div class="account-card__footer">
                <span class="account-card__meta cb-tabular">
                  Opened {{ acc.createdAt | date:'mediumDate' }}
                </span>
                <a
                  mat-button
                  color="primary"
                  [routerLink]="['/app/accounts', acc.id]"
                  [attr.aria-label]="'View details for ' + acc.type + ' account ending in ' + (acc.accountNumber.slice(-4))">
                  <span>View Details</span>
                  <mat-icon>chevron_right</mat-icon>
                </a>
              </div>
            </article>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
    }

    .accounts-page {
      max-width: 1040px;
    }

    .page-top-bar {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: var(--cb-space-md);
      flex-wrap: wrap;
      gap: var(--cb-space-md);
    }

    .page-top-bar__actions {
      margin-top: var(--cb-space-xs);
    }

    .open-account-btn {
      height: 42px;
      padding: 0 18px;
      border-radius: var(--cb-radius-pill);
      font-weight: 500;
    }

    .accounts-skeleton-grid {
      display: flex;
      flex-direction: column;
      gap: var(--cb-space-md);
      margin-top: var(--cb-space-md);
    }

    .accounts-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
      gap: var(--cb-space-lg);
      margin-top: var(--cb-space-md);
    }

    .account-card {
      background: var(--cb-surface);
      border: 1px solid var(--cb-border);
      border-radius: var(--cb-radius-lg);
      padding: var(--cb-space-lg);
      box-shadow: var(--cb-shadow-1);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      transition: transform var(--cb-transition), box-shadow var(--cb-transition), border-color var(--cb-transition);

      &:hover {
        border-color: var(--cb-periwinkle);
        box-shadow: var(--cb-shadow-2);
      }

      &--frozen {
        border-left: 4px solid var(--cb-warning);
      }

      &--closed {
        opacity: 0.85;
        border-left: 4px solid var(--cb-status-closed);
        background: #fafafc;
      }
    }

    .account-card__top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: var(--cb-space-sm);
    }

    .account-card__info {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .account-card__type {
      font-size: 16px;
      font-weight: 500;
      color: var(--cb-ink);
    }

    .account-card__number {
      font-size: 13px;
      color: var(--cb-ink-secondary);
    }

    .account-card__status-notice {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: var(--cb-radius-xs);
      font-size: 12px;
      font-weight: 500;
      margin-bottom: var(--cb-space-sm);

      mat-icon {
        font-size: 16px;
        width: 16px;
        height: 16px;
      }

      &--frozen {
        background-color: var(--cb-warning-bg);
        color: #7a4600;
      }

      &--closed {
        background-color: var(--cb-status-closed-bg);
        color: var(--cb-ink-secondary);
      }
    }

    .account-card__balance-block {
      margin: var(--cb-space-md) 0;
    }

    .account-card__balance-label {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      font-weight: 500;
      color: var(--cb-ink-secondary);
      display: block;
      margin-bottom: 2px;
    }

    .account-card__footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-top: 1px solid var(--cb-border);
      padding-top: var(--cb-space-sm);
      margin-top: var(--cb-space-sm);
    }

    .account-card__meta {
      font-size: 12px;
      color: var(--cb-slate);
    }

    @media (max-width: 600px) {
      .accounts-grid {
        grid-template-columns: 1fr;
      }

      .page-top-bar {
        flex-direction: column;
        align-items: stretch;
      }

      .page-top-bar__actions {
        margin-top: 0;
      }

      .open-account-btn {
        width: 100%;
      }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerAccountsComponent implements OnInit {
  private readonly accountsService = inject(AccountsService);
  private readonly dialog = inject(MatDialog);
  private readonly notificationService = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);

  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly accounts = signal<Account[]>([]);

  ngOnInit(): void {
    this.loadAccounts();

    if (this.route.snapshot.queryParamMap.get('open') === 'true') {
      this.openAccountDialog();
    }
  }

  loadAccounts(): void {
    this.loading.set(true);
    this.error.set(null);

    this.accountsService.getAccounts().subscribe({
      next: (accounts) => {
        this.accounts.set(accounts);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err.error?.message || err.message || 'Failed to load accounts.');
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
        this.notificationService.success(
          `Account ${newAccount.accountNumber} opened successfully!`
        );
        this.loadAccounts();
      }
    });
  }
}
