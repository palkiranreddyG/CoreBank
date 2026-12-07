import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  computed,
  OnInit,
} from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { MoneyComponent } from '../../../shared/components/money/money.component';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip.component';
import { MaskedAccountPipe } from '../../../shared/pipes/masked-account.pipe';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { BalanceVisibilityService } from '../../../shared/services/balance-visibility.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AccountsService, CustomersService, Account, CustomerProfile } from '../../../core/api';
import { OpenAccountDialogComponent } from './open-account-dialog.component';

@Component({
  selector: 'app-customer-accounts',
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
  ],
  template: `
    <div class="accounts-page cb-page-enter">
      <app-page-header
        eyebrow="Accounts"
        title="Your Accounts"
        subtitle="View balances, operational statuses, and open additional Savings or Current accounts">
        <div actions class="accounts-actions">
          <button
            type="button"
            class="cb-btn cb-btn--primary"
            [disabled]="!isKycApproved()"
            (click)="openAccountDialog()"
            [attr.title]="!isKycApproved() ? 'KYC approval required before opening accounts' : 'Open Account'">
            <mat-icon aria-hidden="true">add</mat-icon>
            <span>Open Account</span>
          </button>
        </div>
      </app-page-header>

      @if (!loading() && !isKycApproved()) {
        <div class="cb-banner cb-banner--warning" role="status">
          <mat-icon aria-hidden="true">info</mat-icon>
          <div>
            <strong>Account opening requires KYC approval</strong>
            <p>Complete your simulated KYC verification on the Dashboard before opening additional accounts.</p>
          </div>
        </div>
      }

      @if (loading()) {
        <app-loading-skeleton type="card" [rows]="3" />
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
          [description]="isKycApproved()
            ? 'Open your first savings or current account to start transacting.'
            : 'Your primary Savings account will appear here once simulated KYC is approved.'"
          [actionLabel]="isKycApproved() ? 'Open Account' : ''"
          (action)="openAccountDialog()" />
      } @else {
        <div class="accounts-grid" role="list" aria-label="Customer accounts list">
          @for (acc of accounts(); track acc.id) {
            <article
              class="cb-card cb-card--interactive account-card"
              role="listitem"
              [class.account-card--frozen]="acc.status === 'FROZEN'"
              [class.account-card--closed]="acc.status === 'CLOSED'">
              <div class="account-card__top">
                <div>
                  <span class="account-card__type">{{ acc.type }} Account</span>
                  <span class="account-card__number cb-mono">{{ acc.accountNumber | maskedAccount:true }}</span>
                </div>
                <app-status-chip [status]="acc.status" />
              </div>

              @if (acc.status === 'FROZEN') {
                <div class="cb-banner cb-banner--warning" role="alert" style="margin: 12px 0 0;">
                  <mat-icon aria-hidden="true">lock</mat-icon>
                  <span>Account frozen — outgoing transfers are restricted.</span>
                </div>
              } @else if (acc.status === 'CLOSED') {
                <div class="cb-banner cb-banner--closed" role="status" style="margin: 12px 0 0;">
                  <mat-icon aria-hidden="true">block</mat-icon>
                  <span>Account closed — historical statements remain available.</span>
                </div>
              }

              <div class="account-card__balance-block">
                <span class="cb-eyebrow">Available Balance</span>
                <div class="account-card__balance-val">
                  <app-money [amount]="acc.balance" size="large" [masked]="visibility.hidden()" />
                </div>
              </div>

              <div class="account-card__footer">
                <span class="cb-hint">Opened {{ acc.createdAt | date:'mediumDate' }}</span>
                <div class="account-card__links">
                  @if (acc.status === 'ACTIVE') {
                    <a
                      routerLink="/app/payments"
                      [queryParams]="{ fromAccountId: acc.id }"
                      class="cb-btn cb-btn--subtle cb-btn--sm">
                      Send
                    </a>
                  }
                  <a
                    [routerLink]="['/app/accounts', acc.id]"
                    class="cb-btn cb-btn--secondary cb-btn--sm">
                    View Details
                  </a>
                </div>
              </div>
            </article>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .accounts-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .accounts-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
      gap: var(--cb-space-lg);
    }
    .account-card {
      display: flex; flex-direction: column; justify-content: space-between;
      &--closed { background: var(--cb-pale-lilac); }
      &__top { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
      &__type { display: block; font-size: 17px; font-weight: 600; color: var(--cb-ink); }
      &__number { display: block; font-size: 13px; color: var(--cb-ink-secondary); margin-top: 2px; }
      &__balance-block { margin: var(--cb-space-lg) 0 var(--cb-space-md); }
      &__balance-val { margin-top: 4px; }
      &__footer {
        display: flex; justify-content: space-between; align-items: center; gap: 8px;
        padding-top: var(--cb-space-sm); border-top: 1px solid var(--cb-border);
      }
      &__links { display: flex; gap: 6px; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerAccountsComponent implements OnInit {
  private readonly accountsService = inject(AccountsService);
  private readonly customersService = inject(CustomersService);
  private readonly dialog = inject(MatDialog);
  private readonly notificationService = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  readonly visibility = inject(BalanceVisibilityService);

  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly accounts = signal<Account[]>([]);
  readonly profile = signal<CustomerProfile | null>(null);

  readonly isKycApproved = computed(() => {
    const s = (this.profile()?.status ?? '').toUpperCase();
    return s === 'KYC_APPROVED' || s === 'ACTIVE' || (!s && this.accounts().length > 0);
  });

  ngOnInit(): void {
    this.loadAccounts();
    if (this.route.snapshot.queryParamMap.get('open') === 'true') {
      this.openAccountDialog();
    }
  }

  loadAccounts(): void {
    this.loading.set(true);
    this.error.set(null);

    forkJoin({
      accounts: this.accountsService.getAccounts(),
      profile: this.customersService.getProfile().pipe(catchError(() => of(null))),
    }).subscribe({
      next: ({ accounts, profile }) => {
        this.accounts.set(accounts);
        this.profile.set(profile);
        this.loading.set(false);
      },
      error: err => {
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
        this.notificationService.success(`Account ${newAccount.accountNumber} opened successfully.`);
        this.loadAccounts();
      }
    });
  }
}
