import {
  Component, ChangeDetectionStrategy, inject, signal, computed, OnInit, DestroyRef
} from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';

import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

import { AccountsService } from '../../../core/api/accounts.service';
import { Account, TransactionItem, TransactionPage } from '../../../core/api/account.models';

type SortDir = 'desc' | 'asc';
type TxType = 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER' | 'INTEREST' | '';

@Component({
  selector: 'app-customer-history',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, FormsModule, DatePipe,
    MatIconModule, MatButtonModule, MatSelectModule,
    PageHeaderComponent, LoadingSkeletonComponent, EmptyStateComponent, ErrorStateComponent,
    MoneyPipe,
  ],
  template: `
    <app-page-header eyebrow="Customer" title="Transaction History" subtitle="Browse your past transactions with filters" />

    <div class="hist-container">
      <!-- Filters bar -->
      <section class="hist-filters" aria-label="Transaction filters">
        <div class="filter-row">
          <!-- Account selector -->
          <div class="filter-group">
            <label class="filter-label" for="histAccount">Account</label>
            <select id="histAccount" class="filter-select" [(ngModel)]="selectedAccountId" (ngModelChange)="onFilterChange()">
              @for (acc of accounts(); track acc.id) {
                <option [value]="acc.id">{{ acc.type }} · ····{{ acc.accountNumber.slice(-4) }}</option>
              }
            </select>
          </div>

          <!-- Date from -->
          <div class="filter-group">
            <label class="filter-label" for="histFrom">From</label>
            <input id="histFrom" type="date" class="filter-input" [(ngModel)]="fromDate" (ngModelChange)="onFilterChange()" />
          </div>

          <!-- Date to -->
          <div class="filter-group">
            <label class="filter-label" for="histTo">To</label>
            <input id="histTo" type="date" class="filter-input" [(ngModel)]="toDate" (ngModelChange)="onFilterChange()" />
          </div>

          <!-- Type filter -->
          <div class="filter-group">
            <label class="filter-label" for="histType">Type</label>
            <select id="histType" class="filter-select" [(ngModel)]="typeFilter" (ngModelChange)="onFilterChange()">
              <option value="">All types</option>
              <option value="DEPOSIT">Deposit</option>
              <option value="WITHDRAWAL">Withdrawal</option>
              <option value="TRANSFER">Transfer</option>
              <option value="INTEREST">Interest</option>
            </select>
          </div>

          <!-- Sort -->
          <div class="filter-group">
            <label class="filter-label" for="histSort">Sort</label>
            <select id="histSort" class="filter-select" [(ngModel)]="sortDir" (ngModelChange)="onFilterChange()">
              <option value="desc">Newest first</option>
              <option value="asc">Oldest first</option>
            </select>
          </div>

          <button mat-stroked-button type="button" class="filter-clear-btn" (click)="clearFilters()">
            <mat-icon>clear</mat-icon> Clear
          </button>
        </div>
      </section>

      <!-- Loading -->
      @if (loading()) {
        <app-loading-skeleton type="table" [rows]="8" />
      }

      <!-- Error -->
      @if (!loading() && error()) {
        <app-error-state title="Could not load transactions" [message]="error()!" (retry)="loadTransactions()" />
      }

      <!-- Results -->
      @if (!loading() && !error()) {
        @if (transactions().length === 0) {
          <app-empty-state icon="receipt_long" title="No transactions found" description="Try adjusting your filters or date range." />
        } @else {
          <!-- Summary line -->
          <p class="hist-summary" aria-live="polite">
            Showing {{ transactions().length }} of {{ totalElements() }} transactions
          </p>

          <!-- Desktop table -->
          <div class="hist-table-wrap" role="region" aria-label="Transaction list">
            <table class="cb-table" aria-label="Transactions">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Reference</th>
                  <th scope="col">Description</th>
                  <th scope="col">Type</th>
                  <th scope="col">Counterparty</th>
                  <th scope="col" class="col-num">Amount</th>
                  <th scope="col" class="col-num">Balance After</th>
                </tr>
              </thead>
              <tbody>
                @for (tx of transactions(); track tx.transactionId) {
                  <tr>
                    <td class="col-date">{{ tx.postedAt | date:'dd MMM yyyy, HH:mm' }}</td>
                    <td class="col-ref"><code class="ref-code">{{ tx.reference }}</code></td>
                    <td class="col-desc">{{ tx.description || '—' }}</td>
                    <td><span class="type-chip type-chip--{{ tx.type.toLowerCase() }}">{{ tx.type }}</span></td>
                    <td class="col-cp">{{ tx.counterparty || '—' }}</td>
                    <td class="col-num">
                      <span class="tx-amount {{ tx.direction === 'CR' ? 'tx-amount--cr' : 'tx-amount--dr' }}"
                            [attr.aria-label]="(tx.direction === 'CR' ? 'Credit ' : 'Debit ') + (tx.amount | money)">
                        {{ tx.direction === 'CR' ? '+' : '−' }}{{ tx.amount | money }}
                      </span>
                    </td>
                    <td class="col-num cb-tabular">{{ tx.balanceAfter | money }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <!-- Mobile cards -->
          <div class="hist-cards" aria-label="Transactions" role="list">
            @for (tx of transactions(); track tx.transactionId) {
              <article class="hist-card" role="listitem">
                <div class="hist-card__header">
                  <span class="type-chip type-chip--{{ tx.type.toLowerCase() }}">{{ tx.type }}</span>
                  <span class="tx-amount {{ tx.direction === 'CR' ? 'tx-amount--cr' : 'tx-amount--dr' }}"
                        [attr.aria-label]="(tx.direction === 'CR' ? 'Credit ' : 'Debit ') + (tx.amount | money)">
                    {{ tx.direction === 'CR' ? '+' : '−' }}{{ tx.amount | money }}
                  </span>
                </div>
                <p class="hist-card__ref">{{ tx.reference }}</p>
                @if (tx.description) {
                  <p class="hist-card__desc">{{ tx.description }}</p>
                }
                <div class="hist-card__meta">
                  <span>{{ tx.postedAt | date:'dd MMM yyyy, HH:mm' }}</span>
                  @if (tx.counterparty) {
                    <span>· {{ tx.counterparty }}</span>
                  }
                </div>
                <div class="hist-card__balance">Balance after: <strong>{{ tx.balanceAfter | money }}</strong></div>
              </article>
            }
          </div>

          <!-- Pagination -->
          @if (totalPages() > 1) {
            <nav class="hist-pagination" aria-label="Pagination">
              <button mat-stroked-button [disabled]="currentPage() === 0" (click)="goToPage(currentPage() - 1)" aria-label="Previous page">
                <mat-icon>chevron_left</mat-icon>
              </button>
              <span class="pag-info">Page {{ currentPage() + 1 }} of {{ totalPages() }}</span>
              <button mat-stroked-button [disabled]="currentPage() >= totalPages() - 1" (click)="goToPage(currentPage() + 1)" aria-label="Next page">
                <mat-icon>chevron_right</mat-icon>
              </button>
            </nav>
          }
        }
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .hist-container { padding: var(--cb-space-lg) var(--cb-space-xl); max-width: 1200px; margin: 0 auto; }
    .hist-filters { background: var(--cb-surface); border: 1px solid var(--cb-border); border-radius: var(--cb-radius-md); padding: var(--cb-space-md); margin-bottom: var(--cb-space-lg); }
    .filter-row { display: flex; flex-wrap: wrap; gap: var(--cb-space-sm); align-items: flex-end; }
    .filter-group { display: flex; flex-direction: column; gap: 4px; min-width: 120px; }
    .filter-label { font-size: 11px; font-weight: 500; color: var(--cb-ink-secondary); text-transform: uppercase; letter-spacing: 0.05em; }
    .filter-select, .filter-input { height: 36px; padding: 0 10px; border: 1px solid var(--cb-border); border-radius: var(--cb-radius-sm); background: var(--cb-canvas); color: var(--cb-ink); font-size: 13px; }
    .filter-clear-btn { align-self: flex-end; }
    .hist-summary { font-size: 13px; color: var(--cb-ink-secondary); margin-bottom: var(--cb-space-sm); }
    .hist-table-wrap { overflow-x: auto; }
    .col-date { white-space: nowrap; font-size: 12px; color: var(--cb-ink-secondary); }
    .col-ref { font-size: 12px; }
    .col-desc { max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
    .col-cp { font-size: 12px; }
    .col-num { text-align: right; }
    .ref-code { font-size: 11px; background: var(--cb-lavender); padding: 2px 6px; border-radius: var(--cb-radius-xs); }
    .hist-cards { display: none; flex-direction: column; gap: var(--cb-space-sm); }
    .hist-card { background: var(--cb-surface); border: 1px solid var(--cb-border); border-radius: var(--cb-radius-md); padding: var(--cb-space-md); }
    .hist-card__header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
    .hist-card__ref { font-size: 11px; color: var(--cb-ink-secondary); margin: 0 0 4px 0; font-family: monospace; }
    .hist-card__desc { font-size: 13px; color: var(--cb-ink); margin: 0 0 6px 0; }
    .hist-card__meta { font-size: 12px; color: var(--cb-ink-secondary); margin-bottom: 6px; }
    .hist-card__balance { font-size: 13px; color: var(--cb-ink-secondary); }
    .hist-pagination { display: flex; justify-content: center; align-items: center; gap: var(--cb-space-md); margin-top: var(--cb-space-xl); }
    .pag-info { font-size: 13px; color: var(--cb-ink-secondary); }
    @media (max-width: 600px) {
      .hist-container { padding: var(--cb-space-md); }
      .hist-table-wrap { display: none; }
      .hist-cards { display: flex; }
      .filter-row { flex-direction: column; }
      .filter-group { min-width: 100%; }
      .filter-select, .filter-input { width: 100%; }
    }
  `],
})
export class CustomerHistoryComponent implements OnInit {
  private readonly accountsService = inject(AccountsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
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

  ngOnInit(): void {
    this.accountsService.getAccounts().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        const accs = this.accounts();
        if (accs.length > 0) {
          // Read initial state from URL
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
    this.accountsService.getTransactions(this.selectedAccountId, this.buildQuery())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          const items = page.content ?? page.items ?? page.transactions ?? [];
          this.transactions.set(items);
          this.totalElements.set(page.totalElements ?? 0);
          this.totalPages.set(page.totalPages ?? 0);
          this.loading.set(false);
        },
        error: (err) => {
          this.error.set(err.error?.message ?? err.message ?? 'Failed to load transactions');
          this.loading.set(false);
        },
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
