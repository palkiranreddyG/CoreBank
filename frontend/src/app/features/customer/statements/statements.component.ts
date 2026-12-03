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
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';

import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

import { AccountsService } from '../../../core/api/accounts.service';
import { StatementResponse } from '../../../core/api/account.models';

export const MAX_STATEMENT_DAYS = 366;

@Component({
  selector: 'app-customer-statements',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    DatePipe,
    MatIconModule,
    PageHeaderComponent,
    LoadingSkeletonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    MoneyPipe,
  ],
  template: `
    <div class="stmt-page cb-page-enter">
      <app-page-header
        eyebrow="Reporting"
        title="Account Statement"
        subtitle="Generate running-balance statements for up to 366 days and print or save as PDF" />

      <section class="cb-card stmt-controls no-print" aria-label="Statement parameters">
        <div class="filter-row">
          <div class="cb-field filter-group">
            <label class="cb-label" for="stmtAccount">Account</label>
            <select id="stmtAccount" class="cb-select" [(ngModel)]="selectedAccountId">
              @for (acc of accounts(); track acc.id) {
                <option [value]="acc.id">{{ acc.type }} · ····{{ acc.accountNumber.slice(-4) }}</option>
              }
            </select>
          </div>

          <div class="cb-field filter-group">
            <label class="cb-label" for="stmtFrom">From</label>
            <input id="stmtFrom" type="date" class="cb-input" [(ngModel)]="fromDate" />
          </div>

          <div class="cb-field filter-group">
            <label class="cb-label" for="stmtTo">To</label>
            <input id="stmtTo" type="date" class="cb-input" [(ngModel)]="toDate" />
          </div>

          <button type="button" class="cb-btn cb-btn--primary" (click)="generateStatement()" [disabled]="!!rangeError()">
            <mat-icon aria-hidden="true">search</mat-icon>
            <span>View Statement</span>
          </button>

          @if (statement()) {
            <button type="button" class="cb-btn cb-btn--secondary" (click)="print()">
              <mat-icon aria-hidden="true">print</mat-icon>
              <span>Print / PDF</span>
            </button>
          }
        </div>

        @if (rangeError()) {
          <p class="cb-error-text" role="alert" style="margin-top:8px;">{{ rangeError() }}</p>
        }
      </section>

      @if (loading()) {
        <app-loading-skeleton type="table" [rows]="8" />
      }

      @if (!loading() && fetchError()) {
        <app-error-state title="Could not load statement" [message]="fetchError()!" (retry)="generateStatement()" />
      }

      @if (!loading() && !fetchError() && statement(); as stmt) {
        <div class="cb-card cb-statement-summary print-area" id="statementPrintArea">
          <header class="stmt-print-header">
            <h2 class="cb-display">CoreBank — Official Account Statement</h2>
            <p class="cb-mono">{{ stmt.account.accountNumber }} ({{ stmt.account.type }})</p>
          </header>

          <section class="stmt-summary">
            <div class="stmt-summary__grid">
              <div>
                <span class="cb-eyebrow">Account</span>
                <p class="stmt-val cb-mono">{{ stmt.account.accountNumber }} ({{ stmt.account.type }})</p>
              </div>
              <div>
                <span class="cb-eyebrow">Period</span>
                <p class="stmt-val">{{ stmt.from | date:'dd MMM yyyy' }} – {{ stmt.to | date:'dd MMM yyyy' }}</p>
              </div>
              <div>
                <span class="cb-eyebrow">Opening Balance</span>
                <p class="stmt-val cb-tabular">{{ stmt.openingBalance | money }}</p>
              </div>
              <div>
                <span class="cb-eyebrow">Closing Balance</span>
                <p class="stmt-val cb-tabular cb-closing-balance" style="font-weight:700;">{{ stmt.closingBalance | money }}</p>
              </div>
              <div>
                <span class="cb-eyebrow">Total Debits</span>
                <p class="stmt-val cb-tabular cb-debit">{{ stmt.totalDebits | money }}</p>
              </div>
              <div>
                <span class="cb-eyebrow">Total Credits</span>
                <p class="stmt-val cb-tabular cb-credit">{{ stmt.totalCredits | money }}</p>
              </div>
            </div>
          </section>

          @if (stmt.entries.length === 0) {
            <app-empty-state icon="description" title="No entries in this period" description="Opening and closing balances are shown above." />
          } @else {
            <div class="cb-table-wrapper">
              <table class="cb-table" aria-label="Account statement ledger">
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">Date</th>
                    <th scope="col">Reference</th>
                    <th scope="col">Description</th>
                    <th scope="col" class="cb-col-right">Debit</th>
                    <th scope="col" class="cb-col-right">Credit</th>
                    <th scope="col" class="cb-col-right">Running Balance</th>
                  </tr>
                </thead>
                <tbody>
                  @for (e of stmt.entries; track e.lineNumber) {
                    <tr>
                      <td class="cb-tabular">{{ e.lineNumber }}</td>
                      <td class="cb-tabular" style="white-space:nowrap;">{{ e.postedAt | date:'dd MMM yyyy, HH:mm' }}</td>
                      <td><code class="cb-mono">{{ e.reference }}</code></td>
                      <td>{{ e.description || '—' }}</td>
                      <td class="cb-col-right cb-tabular cb-debit">{{ e.debit > 0 ? (e.debit | money) : '—' }}</td>
                      <td class="cb-col-right cb-tabular cb-credit">{{ e.credit > 0 ? (e.credit | money) : '—' }}</td>
                      <td class="cb-col-right cb-tabular" style="font-weight:600;">{{ e.runningBalance | money }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>

            @if ((stmt.totalPages ?? 0) > 1) {
              <div class="cb-pagination no-print">
                <span>Page {{ stmtPage() + 1 }} of {{ stmt.totalPages }}</span>
                <div class="cb-pagination__controls">
                  <button type="button" class="cb-btn cb-btn--secondary cb-btn--sm" [disabled]="stmtPage() === 0" (click)="goStmtPage(stmtPage() - 1)">Previous</button>
                  <button type="button" class="cb-btn cb-btn--secondary cb-btn--sm" [disabled]="stmtPage() >= (stmt.totalPages ?? 1) - 1" (click)="goStmtPage(stmtPage() + 1)">Next</button>
                </div>
              </div>
            }
          }
        </div>
      }

      @if (!loading() && !fetchError() && !statement()) {
        <app-empty-state
          icon="description"
          title="Select a period to view your statement"
          description="Default range is the last 30 days (maximum 366 days per statement)."
          actionLabel="View Statement"
          (action)="generateStatement()" />
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .stmt-controls { margin-bottom: var(--cb-space-lg); padding: var(--cb-space-md); }
    .filter-row { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end; }
    .filter-group { flex: 1 1 160px; min-width: 140px; }
    .stmt-print-header { display: none; margin-bottom: 16px; @media print { display: block; } }
    .stmt-summary { padding-bottom: var(--cb-space-md); margin-bottom: var(--cb-space-md); border-bottom: 1px solid var(--cb-border); }
    .stmt-summary__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: var(--cb-space-md); }
    .stmt-val { font-size: 14.5px; font-weight: 500; margin-top: 4px; }
  `],
})
export class CustomerStatementsComponent implements OnInit {
  private readonly accountsService = inject(AccountsService);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  readonly accounts = computed(() => this.accountsService.accounts());
  readonly loading = signal(false);
  readonly fetchError = signal<string | null>(null);
  readonly statement = signal<StatementResponse | null>(null);
  readonly stmtPage = signal(0);

  selectedAccountId = 0;
  private readonly _fromDate = signal('');
  private readonly _toDate = signal('');

  get fromDate(): string { return this._fromDate(); }
  set fromDate(val: string) { this._fromDate.set(val); }

  get toDate(): string { return this._toDate(); }
  set toDate(val: string) { this._toDate.set(val); }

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
    const today = new Date();
    this.toDate = today.toISOString().slice(0, 10);
    const prior = new Date(today);
    prior.setDate(prior.getDate() - 30);
    this.fromDate = prior.toISOString().slice(0, 10);

    const qAccId = Number(this.route?.snapshot.queryParamMap.get('accountId') ?? 0);
    this.accountsService.getAccounts().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        const accs = this.accounts();
        if (accs.length > 0) {
          this.selectedAccountId = qAccId > 0 ? qAccId : accs[0].id;
        }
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
    this.accountsService
      .getStatement(this.selectedAccountId, this.fromDate, this.toDate, page, 50)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: s => {
          this.statement.set(s);
          this.loading.set(false);
        },
        error: err => {
          this.fetchError.set(err.error?.message ?? err.message ?? 'Failed to load statement');
          this.loading.set(false);
        },
      });
  }

  print(): void {
    window.print();
  }
}
