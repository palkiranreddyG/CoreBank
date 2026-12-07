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
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';

import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { isCreditDirection } from '../../../shared/utils/money.utils';

import { AccountsService } from '../../../core/api/accounts.service';
import { TransactionItem } from '../../../core/api/account.models';
import { ReceiptDialogComponent } from './receipt-dialog.component';

type SortDir = 'desc' | 'asc';
type TxType = 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER' | 'INTEREST' | '';

@Component({
  selector: 'app-customer-history',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    DatePipe,
    MatIconModule,
    MatDialogModule,
    PageHeaderComponent,
    LoadingSkeletonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    MoneyPipe,
  ],
  template: `
    <div class="hist-page cb-page-enter">
      <app-page-header
        eyebrow="Ledger"
        title="Transaction History"
        subtitle="Filter posted transactions by account, date range, and type, or inspect verified receipts" />

      <section class="cb-card hist-filters" aria-label="Transaction filters">
        <div class="filter-row">
          <div class="cb-field filter-group">
            <label class="cb-label" for="histAccount">Account</label>
            <select id="histAccount" class="cb-select" [(ngModel)]="selectedAccountId" (ngModelChange)="onFilterChange()">
              @for (acc of accounts(); track acc.id) {
                <option [value]="acc.id">{{ acc.type }} · ····{{ acc.accountNumber.slice(-4) }}</option>
              }
            </select>
          </div>

          <div class="cb-field filter-group">
            <label class="cb-label" for="histFrom">From</label>
            <input id="histFrom" type="date" class="cb-input" [(ngModel)]="fromDate" (ngModelChange)="onFilterChange()" />
          </div>

          <div class="cb-field filter-group">
            <label class="cb-label" for="histTo">To</label>
            <input id="histTo" type="date" class="cb-input" [(ngModel)]="toDate" (ngModelChange)="onFilterChange()" />
          </div>

          <div class="cb-field filter-group">
            <label class="cb-label" for="histType">Type</label>
            <select id="histType" class="cb-select" [(ngModel)]="typeFilter" (ngModelChange)="onFilterChange()">
              <option value="">All types</option>
              <option value="DEPOSIT">Deposit</option>
              <option value="WITHDRAWAL">Withdrawal</option>
              <option value="TRANSFER">Transfer</option>
              <option value="INTEREST">Interest</option>
            </select>
          </div>

          <div class="cb-field filter-group">
            <label class="cb-label" for="histSort">Sort</label>
            <select id="histSort" class="cb-select" [(ngModel)]="sortDir" (ngModelChange)="onFilterChange()">
              <option value="desc">Newest first</option>
              <option value="asc">Oldest first</option>
            </select>
          </div>

          <button type="button" class="cb-btn cb-btn--secondary" (click)="clearFilters()">
            <mat-icon aria-hidden="true">clear</mat-icon>
            <span>Clear</span>
          </button>
        </div>
      </section>

      @if (loading()) {
        <app-loading-skeleton type="table" [rows]="8" />
      }

      @if (!loading() && error()) {
        <app-error-state title="Could not load transactions" [message]="error()!" (retry)="loadTransactions()" />
      }

      @if (!loading() && !error()) {
        @if (transactions().length === 0) {
          <app-empty-state
            icon="receipt_long"
            title="No transactions found"
            description="Try adjusting your filters or selecting another account." />
        } @else {
          <p class="cb-hint hist-summary" aria-live="polite">
            Showing {{ transactions().length }} of {{ totalElements() }} transactions
          </p>

          <!-- Desktop Table -->
          <div class="cb-table-wrapper hist-table-wrap" role="region" aria-label="Transaction list">
            <table class="cb-table" aria-label="Transactions">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Reference</th>
                  <th scope="col">Description</th>
                  <th scope="col">Type</th>
                  <th scope="col">Counterparty</th>
                  <th scope="col" class="cb-col-right">Amount</th>
                  <th scope="col" class="cb-col-right">Balance After</th>
                  <th scope="col" class="cb-col-right">Receipt</th>
                </tr>
              </thead>
              <tbody>
                @for (tx of transactions(); track tx.transactionId) {
                  @let credit = isCredit(tx.direction);
                  <tr>
                    <td class="cb-tabular" style="white-space:nowrap;">{{ tx.postedAt | date:'dd MMM yyyy, HH:mm' }}</td>
                    <td><code class="cb-mono">{{ tx.reference }}</code></td>
                    <td>{{ tx.description || '—' }}</td>
                    <td><span class="type-chip type-chip--{{ tx.type.toLowerCase() }}">{{ tx.type }}</span></td>
                    <td class="cb-mono">{{ tx.counterparty || '—' }}</td>
                    <td class="cb-col-right cb-tabular" style="white-space:nowrap;" [class.cb-credit]="credit" [class.cb-debit]="!credit">
                      {{ credit ? '+' : '−' }}{{ tx.amount | money }}
                    </td>
                    <td class="cb-col-right cb-tabular" style="white-space:nowrap;">{{ tx.balanceAfter | money }}</td>
                    <td class="cb-col-right">
                      <button type="button" class="cb-btn cb-btn--ghost cb-btn--sm" (click)="openReceipt(tx.reference)">
                        Receipt
                      </button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <!-- Mobile Cards -->
          <div class="hist-cards">
            @for (tx of transactions(); track tx.transactionId) {
              @let credit = isCredit(tx.direction);
              <article class="cb-card cb-card--interactive hist-card">
                <div class="hist-card__top">
                  <span class="type-chip type-chip--{{ tx.type.toLowerCase() }}">{{ tx.type }}</span>
                  <span class="cb-tabular" [class.cb-credit]="credit" [class.cb-debit]="!credit">
                    {{ credit ? '+' : '−' }}{{ tx.amount | money }}
                  </span>
                </div>
                <p class="hist-card__desc">{{ tx.description || tx.type }}</p>
                <p class="cb-mono cb-hint">{{ tx.reference }}</p>
                <div class="hist-card__foot">
                  <span class="cb-hint cb-tabular">{{ tx.postedAt | date:'dd MMM yyyy, HH:mm' }} · Bal: {{ tx.balanceAfter | money }}</span>
                  <button type="button" class="cb-btn cb-btn--secondary cb-btn--sm" (click)="openReceipt(tx.reference)">
                    Receipt
                  </button>
                </div>
              </article>
            }
          </div>

          @if (totalPages() > 1) {
            <div class="cb-pagination">
              <span>Page {{ currentPage() + 1 }} of {{ totalPages() }}</span>
              <div class="cb-pagination__controls">
                <button type="button" class="cb-btn cb-btn--secondary cb-btn--sm" [disabled]="currentPage() === 0" (click)="goToPage(currentPage() - 1)">Previous</button>
                <button type="button" class="cb-btn cb-btn--secondary cb-btn--sm" [disabled]="currentPage() >= totalPages() - 1" (click)="goToPage(currentPage() + 1)">Next</button>
              </div>
            </div>
          }
        }
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .hist-filters { margin-bottom: var(--cb-space-lg); padding: var(--cb-space-md); }
    .filter-row { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end; }
    .filter-group { flex: 1 1 150px; min-width: 130px; }
    @media (max-width: 520px) {
      .filter-group:first-child { flex: 1 1 100%; }
    }
    .hist-summary { margin-bottom: 10px; }
    .hist-cards { display: none; flex-direction: column; gap: 10px; }
    .hist-card { display: flex; flex-direction: column; gap: 6px; padding: var(--cb-space-md); }
    .hist-card__top { display: flex; justify-content: space-between; align-items: center; font-size: 16px; }
    .hist-card__desc { font-size: 14px; font-weight: 500; }
    .hist-card__foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding-top: 8px; border-top: 1px solid var(--cb-border); }
    @media (max-width: 780px) {
      .hist-table-wrap { display: none; }
      .hist-cards { display: flex; }
    }
  `],
})
export class CustomerHistoryComponent implements OnInit {
  private readonly accountsService = inject(AccountsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly accounts = computed(() => this.accountsService.accounts());
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly transactions = signal<TransactionItem[]>([]);
  readonly totalElements = signal(0);
  readonly totalPages = signal(0);
  readonly currentPage = signal(0);

  selectedAccountId = 0;
  fromDate = '';
  toDate = '';
  typeFilter: TxType = '';
  sortDir: SortDir = 'desc';
  pageSize = 20;

  isCredit(direction: string): boolean {
    return isCreditDirection(direction);
  }

  ngOnInit(): void {
    this.accountsService.getAccounts().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        const accs = this.accounts();
        if (accs.length > 0) {
          const snap = this.route.snapshot.queryParamMap;
          const qAccId = snap.get('accountId');
          this.selectedAccountId = qAccId ? Number(qAccId) : (accs[0]?.id ?? 0);
          this.fromDate = snap.get('from') ?? '';
          this.toDate = snap.get('to') ?? '';
          this.typeFilter = (snap.get('type') ?? '') as TxType;
          this.sortDir = (snap.get('sort') ?? 'desc') as SortDir;
          const qPage = snap.get('page');
          this.currentPage.set(qPage ? Number(qPage) : 0);
          this.loadTransactions();
        }
      },
    });
  }

  buildQuery() {
    return {
      page: this.currentPage(),
      size: this.pageSize,
      sort: this.sortDir,
      from: this.fromDate || undefined,
      to: this.toDate || undefined,
      type: this.typeFilter || undefined,
    };
  }

  loadTransactions(): void {
    if (!this.selectedAccountId) return;
    this.loading.set(true);
    this.error.set(null);
    this.syncUrl();
    this.accountsService
      .getTransactions(this.selectedAccountId, this.buildQuery())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: page => {
          const items = page.content ?? page.items ?? page.transactions ?? [];
          this.transactions.set(items);
          this.totalElements.set(page.totalElements ?? 0);
          this.totalPages.set(page.totalPages ?? 0);
          this.loading.set(false);
        },
        error: err => {
          this.error.set(err.error?.message ?? err.message ?? 'Failed to load transactions');
          this.loading.set(false);
        },
      });
  }

  openReceipt(reference: string): void {
    this.dialog.open(ReceiptDialogComponent, {
      data: { reference },
      maxWidth: '95vw',
      panelClass: 'cb-dialog-panel',
    });
  }

  onFilterChange(): void {
    this.currentPage.set(0);
    this.loadTransactions();
  }

  goToPage(p: number): void {
    this.currentPage.set(p);
    this.loadTransactions();
  }

  clearFilters(): void {
    this.fromDate = '';
    this.toDate = '';
    this.typeFilter = '';
    this.sortDir = 'desc';
    this.currentPage.set(0);
    this.loadTransactions();
  }

  private syncUrl(): void {
    const qp: Record<string, string> = {
      accountId: String(this.selectedAccountId),
      sort: this.sortDir,
      page: String(this.currentPage()),
    };
    if (this.fromDate) qp['from'] = this.fromDate;
    if (this.toDate) qp['to'] = this.toDate;
    if (this.typeFilter) qp['type'] = this.typeFilter;
    this.router.navigate([], { queryParams: qp, replaceUrl: true });
  }
}
