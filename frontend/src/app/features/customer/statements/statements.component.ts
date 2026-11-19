import {
  Component, ChangeDetectionStrategy, inject, signal, computed, OnInit, DestroyRef
} from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';

import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

import { AccountsService } from '../../../core/api/accounts.service';
import { Account, StatementEntry, StatementResponse } from '../../../core/api/account.models';

const MAX_STATEMENT_DAYS = 366;

@Component({
  selector: 'app-customer-statements',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, FormsModule, DatePipe,
    MatIconModule, MatButtonModule,
    PageHeaderComponent, LoadingSkeletonComponent, EmptyStateComponent, ErrorStateComponent,
    MoneyPipe,
  ],
  template: `
    <app-page-header eyebrow="Customer" title="Account Statement" subtitle="View and print your account statement" />

    <div class="stmt-container">
      <!-- Controls -->
      <section class="stmt-controls" aria-label="Statement filters">
        <div class="filter-row">
          <div class="filter-group">
            <label class="filter-label" for="stmtAccount">Account</label>
            <select id="stmtAccount" class="filter-select" [(ngModel)]="selectedAccountId">
              @for (acc of accounts(); track acc.id) {
                <option [value]="acc.id">{{ acc.type }} · ····{{ acc.accountNumber.slice(-4) }}</option>
              }
            </select>
          </div>

          <div class="filter-group">
            <label class="filter-label" for="stmtFrom">From</label>
            <input id="stmtFrom" type="date" class="filter-input" [(ngModel)]="fromDate" />
          </div>

          <div class="filter-group">
            <label class="filter-label" for="stmtTo">To</label>
            <input id="stmtTo" type="date" class="filter-input" [(ngModel)]="toDate" />
          </div>

          <button mat-flat-button color="primary" type="button" (click)="generateStatement()" [disabled]="!!rangeError()">
            <mat-icon>search</mat-icon> Generate
          </button>

          @if (statement()) {
            <button mat-stroked-button type="button" class="print-btn" (click)="print()" aria-label="Print or save as PDF">
              <mat-icon>print</mat-icon> Print / PDF
            </button>
          }
        </div>

        @if (rangeError()) {
          <p class="range-error" role="alert">{{ rangeError() }}</p>
        }
      </section>

      <!-- Loading -->
      @if (loading()) {
        <app-loading-skeleton type="table" [rows]="10" />
      }

      <!-- Error -->
      @if (!loading() && fetchError()) {
        <app-error-state title="Could not load statement" [message]="fetchError()!" (retry)="generateStatement()" />
      }

      <!-- Statement -->
      @if (!loading() && !fetchError() && statement(); as stmt) {
        <div class="stmt-card print-area" id="statementPrintArea">
          <!-- Print header (hidden on screen, visible on print) -->
          <header class="stmt-print-header">
            <h1>CoreBank — Account Statement</h1>
            <p>{{ stmt.account.accountNumber }}</p>
          </header>

          <!-- Summary -->
          <section class="stmt-summary">
            <div class="stmt-summary__grid">
              <div class="stmt-kpi">
                <span class="stmt-kpi__label">Account</span>
                <span class="stmt-kpi__value">{{ stmt.account.accountNumber }} ({{ stmt.account.type }})</span>
              </div>
              <div class="stmt-kpi">
                <span class="stmt-kpi__label">Period</span>
                <span class="stmt-kpi__value">{{ stmt.from | date:'dd MMM yyyy' }} – {{ stmt.to | date:'dd MMM yyyy' }}</span>
              </div>
              <div class="stmt-kpi">
                <span class="stmt-kpi__label">Opening Balance</span>
                <span class="stmt-kpi__value cb-tabular">{{ stmt.openingBalance | money }}</span>
              </div>
              <div class="stmt-kpi">
                <span class="stmt-kpi__label">Closing Balance</span>
                <span class="stmt-kpi__value cb-tabular">{{ stmt.closingBalance | money }}</span>
              </div>
              <div class="stmt-kpi">
                <span class="stmt-kpi__label">Total Debits</span>
                <span class="stmt-kpi__value cb-tabular tx-amount--dr">{{ stmt.totalDebits | money }}</span>
              </div>
              <div class="stmt-kpi">
                <span class="stmt-kpi__label">Total Credits</span>
                <span class="stmt-kpi__value cb-tabular tx-amount--cr">{{ stmt.totalCredits | money }}</span>
              </div>
            </div>
          </section>

          <!-- Entries table -->
          @if (stmt.entries && stmt.entries.length > 0) {
            <div class="stmt-table-wrap" role="region" aria-label="Statement entries">
              <table class="cb-table" aria-label="Statement">
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">Date</th>
                    <th scope="col">Reference</th>
                    <th scope="col">Description</th>
                    <th scope="col" class="col-num">Debit</th>
                    <th scope="col" class="col-num">Credit</th>
                    <th scope="col" class="col-num">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  @for (entry of stmt.entries; track entry.lineNumber) {
                    <tr>
                      <td class="col-linenum">{{ entry.lineNumber }}</td>
                      <td class="col-date">{{ entry.postedAt | date:'dd MMM yyyy' }}</td>
                      <td><code class="ref-code">{{ entry.reference }}</code></td>
                      <td class="col-desc">{{ entry.description }}</td>
                      <td class="col-num">
                        @if (entry.debit) {
                          <span class="tx-amount--dr">{{ entry.debit | money }}</span>
                        }
                      </td>
                      <td class="col-num">
                        @if (entry.credit) {
                          <span class="tx-amount--cr">{{ entry.credit | money }}</span>
                        }
                      </td>
                      <td class="col-num cb-tabular">{{ entry.runningBalance | money }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>

            <!-- Statement pagination -->
            @if ((stmt.totalPages ?? 0) > 1) {
              <nav class="hist-pagination" aria-label="Statement pages">
                <button mat-stroked-button [disabled]="stmtPage() === 0" (click)="goStmtPage(stmtPage() - 1)" aria-label="Previous">
                  <mat-icon>chevron_left</mat-icon>
                </button>
                <span class="pag-info">Page {{ stmtPage() + 1 }} of {{ stmt.totalPages }}</span>
                <button mat-stroked-button [disabled]="stmtPage() >= (stmt.totalPages ?? 1) - 1" (click)="goStmtPage(stmtPage() + 1)" aria-label="Next">
                  <mat-icon>chevron_right</mat-icon>
                </button>
              </nav>
            }
          } @else {
            <app-empty-state icon="receipt" title="No entries in this period" description="No transactions found for the selected date range." />
          }
        </div>
      } @else if (!loading() && !fetchError() && !statement()) {
        <app-empty-state icon="description" title="Generate your statement" description="Select an account and date range, then click Generate." />
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .stmt-container { padding: var(--cb-space-lg) var(--cb-space-xl); max-width: 1100px; margin: 0 auto; }
    .stmt-controls { background: var(--cb-surface); border: 1px solid var(--cb-border); border-radius: var(--cb-radius-md); padding: var(--cb-space-md); margin-bottom: var(--cb-space-lg); }
    .filter-row { display: flex; flex-wrap: wrap; gap: var(--cb-space-sm); align-items: flex-end; }
    .filter-group { display: flex; flex-direction: column; gap: 4px; min-width: 140px; }
    .filter-label { font-size: 11px; font-weight: 500; color: var(--cb-ink-secondary); text-transform: uppercase; letter-spacing: 0.05em; }
    .filter-select, .filter-input { height: 36px; padding: 0 10px; border: 1px solid var(--cb-border); border-radius: var(--cb-radius-sm); background: var(--cb-canvas); color: var(--cb-ink); font-size: 13px; }
    .range-error { color: var(--cb-error); font-size: 13px; margin-top: var(--cb-space-sm); }
    .stmt-card { background: var(--cb-surface); border: 1px solid var(--cb-border); border-radius: var(--cb-radius-lg); padding: var(--cb-space-xl); box-shadow: var(--cb-shadow-1); }
    .stmt-summary { margin-bottom: var(--cb-space-xl); border-bottom: 1px solid var(--cb-border); padding-bottom: var(--cb-space-lg); }
    .stmt-summary__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: var(--cb-space-md); }
    .stmt-kpi { display: flex; flex-direction: column; gap: 2px; }
    .stmt-kpi__label { font-size: 11px; font-weight: 500; color: var(--cb-ink-secondary); text-transform: uppercase; letter-spacing: 0.05em; }
    .stmt-kpi__value { font-size: 15px; font-weight: 500; color: var(--cb-ink); }
    .stmt-table-wrap { overflow-x: auto; }
    .col-linenum { font-size: 12px; color: var(--cb-ink-secondary); width: 32px; }
    .col-date { white-space: nowrap; font-size: 12px; color: var(--cb-ink-secondary); }
    .col-desc { font-size: 13px; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .col-num { text-align: right; }
    .print-btn { margin-left: var(--cb-space-sm); }
    .hist-pagination { display: flex; justify-content: center; align-items: center; gap: var(--cb-space-md); margin-top: var(--cb-space-xl); }
    .pag-info { font-size: 13px; color: var(--cb-ink-secondary); }
    .stmt-print-header { display: none; }
    @media print {
      :host { font-size: 12px; }
      .stmt-controls, .hist-pagination, button { display: none !important; }
      .stmt-print-header { display: block; margin-bottom: 16px; }
      .stmt-container { padding: 0; }
      .stmt-card { border: none; box-shadow: none; padding: 0; }
      .cb-table th, .cb-table td { padding: 4px 8px; }
      .col-desc { max-width: none; white-space: normal; }
    }
    @media (max-width: 600px) {
      .stmt-container { padding: var(--cb-space-md); }
      .filter-row { flex-direction: column; }
      .filter-group { min-width: 100%; }
      .filter-select, .filter-input { width: 100%; }
    }
  `],
})
export class CustomerStatementsComponent implements OnInit {
  private readonly accountsService = inject(AccountsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly accounts = computed(() => this.accountsService.accounts());
  readonly loading = signal(false);
  readonly fetchError = signal<string | null>(null);
  readonly statement = signal<StatementResponse | null>(null);
  readonly stmtPage = signal(0);

  selectedAccountId = 0;
  private readonly _fromDate = signal<string>('');
  private readonly _toDate = signal<string>('');

  get fromDate(): string {
    return this._fromDate();
  }
  set fromDate(val: string) {
    this._fromDate.set(val);
  }

  get toDate(): string {
    return this._toDate();
  }
  set toDate(val: string) {
    this._toDate.set(val);
  }

  readonly rangeError = computed<string | null>(() => {
    const from = this._fromDate();
    const to = this._toDate();
    if (!from || !to) return null;
    const f = new Date(from);
    const t = new Date(to);
    if (isNaN(f.getTime()) || isNaN(t.getTime())) return null;
    if (f > t) return 'From date must be before To date.';
    const diffDays = (t.getTime() - f.getTime()) / 86_400_000;
    if (diffDays > MAX_STATEMENT_DAYS) return `Date range cannot exceed ${MAX_STATEMENT_DAYS} days.`;
    return null;
  });

  ngOnInit(): void {
    this.accountsService.getAccounts().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        const accs = this.accounts();
        if (accs.length > 0) this.selectedAccountId = accs[0].id;
        // Default to last 30 days
        const today = new Date();
        this.toDate = today.toISOString().slice(0, 10);
        const prior = new Date(today);
        prior.setDate(prior.getDate() - 30);
        this.fromDate = prior.toISOString().slice(0, 10);
      },
    });
  }

  generateStatement(): void {
    if (this.rangeError() || !this.selectedAccountId || !this.fromDate || !this.toDate) return;
    this.loading.set(true);
    this.fetchError.set(null);
    this.statement.set(null);
    this.stmtPage.set(0);
    this.fetchPage(0);
  }

  goStmtPage(p: number): void {
    this.stmtPage.set(p);
    this.fetchPage(p);
  }

  private fetchPage(page: number): void {
    this.loading.set(true);
    this.accountsService.getStatement(this.selectedAccountId, this.fromDate, this.toDate, page, 50)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => { this.statement.set(s); this.loading.set(false); },
        error: (err) => { this.fetchError.set(err.error?.message ?? err.message ?? 'Failed to load statement'); this.loading.set(false); },
      });
  }

  print(): void {
    window.print();
  }
}

export { MAX_STATEMENT_DAYS };
