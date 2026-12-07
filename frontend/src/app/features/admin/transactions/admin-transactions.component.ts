import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  OnInit,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { Subject } from 'rxjs';
import { debounceTime } from 'rxjs/operators';
import { CommonModule } from '@angular/common';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { AdminService } from '../../../core/api/admin.service';
import { AdminTransactionItem, AdminPage } from '../../../core/api/admin.models';

@Component({
  selector: 'app-admin-transactions',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatTableModule,
    PageHeaderComponent,
    LoadingSkeletonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
  ],
  template: `
    <div class="cb-page-enter">
      <app-page-header eyebrow="Admin" title="Transactions" subtitle="Inspect all transactions across all accounts" />

      <div class="cb-filter-panel">
        <div class="cb-filter-row" style="margin-bottom: 0;">
      <mat-form-field appearance="outline" class="cb-filter-field">
        <mat-label>Account Number</mat-label>
        <input matInput [(ngModel)]="accountNumber" (ngModelChange)="onAccountInput($event)" placeholder="12-digit account" />
        <mat-icon matSuffix>search</mat-icon>
      </mat-form-field>

      <mat-form-field appearance="outline" class="cb-filter-field">
        <mat-label>Type</mat-label>
        <mat-select [(ngModel)]="typeFilter" (ngModelChange)="onFilterChange()">
          <mat-option value="ALL">All types</mat-option>
          <mat-option value="DEPOSIT">Deposit</mat-option>
          <mat-option value="WITHDRAWAL">Withdrawal</mat-option>
          <mat-option value="TRANSFER">Transfer</mat-option>
          <mat-option value="INTEREST">Interest</mat-option>
        </mat-select>
      </mat-form-field>

          <mat-form-field appearance="outline" class="cb-filter-field">
            <mat-label>From date</mat-label>
            <input matInput type="date" [(ngModel)]="fromDate" (ngModelChange)="onFilterChange()" />
          </mat-form-field>

          <mat-form-field appearance="outline" class="cb-filter-field">
            <mat-label>To date</mat-label>
            <input matInput type="date" [(ngModel)]="toDate" (ngModelChange)="onFilterChange()" />
          </mat-form-field>
        </div>
      </div>

    @if (loading()) {
      <app-loading-skeleton [rows]="8" />
    } @else if (error()) {
      <app-error-state [message]="error()!" (retry)="loadTransactions()" />
    } @else if (transactions().length === 0) {
      <app-empty-state icon="receipt_long" title="No transactions found" description="Adjust your filters to see results." />
    } @else {
      <div class="cb-table-wrapper">
        <table mat-table [dataSource]="transactions()" class="cb-admin-table">
          <ng-container matColumnDef="createdAt">
            <th mat-header-cell *matHeaderCellDef>Date</th>
            <td mat-cell *matCellDef="let tx">{{ tx.createdAt | date:'dd MMM yyyy, HH:mm' }}</td>
          </ng-container>
          <ng-container matColumnDef="reference">
            <th mat-header-cell *matHeaderCellDef>Reference</th>
            <td mat-cell *matCellDef="let tx" class="cb-mono">{{ tx.reference }}</td>
          </ng-container>
          <ng-container matColumnDef="type">
            <th mat-header-cell *matHeaderCellDef>Type</th>
            <td mat-cell *matCellDef="let tx">
              <span class="cb-type-chip cb-type-chip--{{ tx.type | lowercase }}">{{ tx.type }}</span>
            </td>
          </ng-container>
          <ng-container matColumnDef="source">
            <th mat-header-cell *matHeaderCellDef>Source</th>
            <td mat-cell *matCellDef="let tx" class="cb-mono">{{ tx.sourceMaskedAccount ?? '—' }}</td>
          </ng-container>
          <ng-container matColumnDef="destination">
            <th mat-header-cell *matHeaderCellDef>Destination</th>
            <td mat-cell *matCellDef="let tx" class="cb-mono">{{ tx.destinationMaskedAccount ?? '—' }}</td>
          </ng-container>
          <ng-container matColumnDef="amount">
            <th mat-header-cell *matHeaderCellDef class="cb-col-right">Amount</th>
            <td mat-cell *matCellDef="let tx" class="cb-col-right cb-tabular">
              <span [class]="tx.type === 'WITHDRAWAL' || tx.type === 'TRANSFER' ? 'cb-debit' : 'cb-credit'">
                {{ (tx.type === 'WITHDRAWAL' || tx.type === 'TRANSFER') ? '−' : '+' }}{{ tx.amount | currency:'INR':'symbol':'1.2-2' }}
              </span>
            </td>
          </ng-container>
          <tr mat-header-row *matHeaderRowDef="columns"></tr>
          <tr mat-row *matRowDef="let row; columns: columns;"></tr>
        </table>
      </div>

      <div class="cb-pagination">
        <span class="cb-pagination__info">
          Page {{ currentPage + 1 }} of {{ totalPages }} &bull; {{ totalElements }} records
        </span>
        <div class="cb-pagination__controls">
          <button mat-icon-button [disabled]="currentPage === 0" (click)="goToPage(currentPage - 1)" aria-label="Previous page">
            <mat-icon>chevron_left</mat-icon>
          </button>
          <button mat-icon-button [disabled]="currentPage >= totalPages - 1" (click)="goToPage(currentPage + 1)" aria-label="Next page">
            <mat-icon>chevron_right</mat-icon>
          </button>
        </div>
      </div>
    }
    </div>
  `,
  styles: [`
    :host { display: block; }
  `],
})
export class AdminTransactionsComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly accountSearch$ = new Subject<string>();

  transactions = signal<AdminTransactionItem[]>([]);
  loading = signal(false);
  error = signal<string | null>(null);

  accountNumber = '';
  typeFilter = 'ALL';
  fromDate = '';
  toDate = '';
  currentPage = 0;
  totalPages = 1;
  totalElements = 0;
  readonly columns = ['createdAt', 'reference', 'type', 'source', 'destination', 'amount'];

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    this.accountNumber = params.get('accountNumber') ?? '';
    this.typeFilter = params.get('type') ?? 'ALL';
    this.fromDate = params.get('from') ?? '';
    this.toDate = params.get('to') ?? '';
    this.currentPage = Number(params.get('page') ?? '0');

    this.accountSearch$.pipe(debounceTime(300)).subscribe(() => {
      this.currentPage = 0;
      this.loadTransactions();
    });

    this.loadTransactions();
  }

  onAccountInput(value: string): void {
    this.accountNumber = value;
    this.accountSearch$.next(value);
  }

  onFilterChange(): void {
    this.currentPage = 0;
    this.loadTransactions();
  }

  loadTransactions(): void {
    this.loading.set(true);
    this.error.set(null);
    this.syncUrl();
    this.adminService.getTransactions({
      accountNumber: this.accountNumber || undefined,
      type: this.typeFilter !== 'ALL' ? this.typeFilter : undefined,
      from: this.fromDate || undefined,
      to: this.toDate || undefined,
      page: this.currentPage,
      size: 20,
    }).subscribe({
      next: (page: AdminPage<AdminTransactionItem>) => {
        this.transactions.set(page.content ?? page.items ?? []);
        this.totalPages = page.totalPages;
        this.totalElements = page.totalElements;
        this.loading.set(false);
      },
      error: (err: { message?: string }) => {
        this.error.set(err?.message ?? 'Failed to load transactions');
        this.loading.set(false);
      },
    });
  }

  goToPage(page: number): void {
    this.currentPage = page;
    this.loadTransactions();
  }

  private syncUrl(): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        accountNumber: this.accountNumber || null,
        type: this.typeFilter !== 'ALL' ? this.typeFilter : null,
        from: this.fromDate || null,
        to: this.toDate || null,
        page: this.currentPage > 0 ? String(this.currentPage) : null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
