import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  OnInit,
  DestroyRef,
} from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { AuthService } from '../../../core/auth/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AdminService } from '../../../core/api/admin.service';
import { AdminAccountItem } from '../../../core/api/admin.models';
import { AccountActionDialogComponent, AccountActionType } from './account-action-dialog.component';

@Component({
  selector: 'app-admin-accounts',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    DatePipe,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatDialogModule,
    PageHeaderComponent,
    StatusChipComponent,
    LoadingSkeletonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    MoneyPipe,
  ],
  template: `
    <app-page-header
      eyebrow="Account Registry"
      title="Account Management"
      subtitle="Search, audit, and manage institutional and retail bank accounts" />

    <div class="admin-page-container cb-page-enter">
      <!-- Search & Filter Controls -->
      <section class="cb-glass-subtle admin-filters-card" aria-label="Account search filters">
        <div class="filters-row">
          <div class="search-wrap">
            <mat-icon class="search-icon" aria-hidden="true">search</mat-icon>
            <input
              type="text"
              class="search-input"
              placeholder="Search by account number or customer name…"
              [ngModel]="searchTerm"
              (ngModelChange)="onSearchInput($event)"
              aria-label="Search accounts" />
            @if (searchTerm) {
              <button
                type="button"
                class="clear-search-btn"
                (click)="clearSearch()"
                aria-label="Clear search">
                <mat-icon>close</mat-icon>
              </button>
            }
          </div>

          <div class="filter-select-wrap">
            <label for="typeFilter" class="filter-label">Type</label>
            <select
              id="typeFilter"
              class="filter-select"
              [(ngModel)]="typeFilter"
              (ngModelChange)="onFilterChange()">
              <option value="ALL">All Types</option>
              <option value="SAVINGS">Savings</option>
              <option value="CURRENT">Current</option>
            </select>
          </div>

          <div class="filter-select-wrap">
            <label for="statusFilter" class="filter-label">Status</label>
            <select
              id="statusFilter"
              class="filter-select"
              [(ngModel)]="statusFilter"
              (ngModelChange)="onFilterChange()">
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="FROZEN">Frozen</option>
              <option value="CLOSED">Closed</option>
            </select>
          </div>

          <button
            mat-stroked-button
            type="button"
            class="reset-filters-btn"
            (click)="resetFilters()">
            <mat-icon>restart_alt</mat-icon> Reset
          </button>
        </div>
      </section>

      <!-- Content State Area -->
      @if (loading()) {
        <app-loading-skeleton type="table" [rows]="8" />
      }

      @if (!loading() && error()) {
        <app-error-state
          title="Failed to load accounts"
          [message]="error()!"
          (retry)="loadAccounts()" />
      }

      @if (!loading() && !error()) {
        @if (accounts().length === 0) {
          <app-empty-state
            icon="account_balance"
            title="No accounts found"
            description="No bank accounts match your search criteria or active filters." />
        } @else {
          <div class="table-card">
            <div class="table-summary">
              Showing {{ accounts().length }} of {{ totalElements() }} accounts
            </div>

            <div class="table-wrap">
              <table class="cb-table" aria-label="Accounts Table">
                <thead>
                  <tr>
                    <th scope="col">Account Number</th>
                    <th scope="col">Customer / Holder</th>
                    <th scope="col">Kind</th>
                    <th scope="col">Type</th>
                    <th scope="col">Status</th>
                    <th scope="col" class="text-right">Balance</th>
                    <th scope="col">Last Activity</th>
                    <th scope="col" class="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  @for (acc of accounts(); track acc.id) {
                    <tr>
                      <td><code class="ref-code">{{ acc.accountNumber }}</code></td>
                      <td class="font-500 cell-truncate">{{ acc.customerName || 'System Account' }}</td>
                      <td>
                        <span class="kind-chip kind-chip--{{ acc.kind.toLowerCase() }}">{{ acc.kind }}</span>
                      </td>
                      <td>{{ acc.type }}</td>
                      <td>
                        <app-status-chip [status]="acc.status" />
                      </td>
                      <td class="text-right cb-tabular font-500">{{ acc.balance | money }}</td>
                      <td class="text-muted">
                        {{ acc.lastTransactionAt ? (acc.lastTransactionAt | date:'dd MMM yyyy') : (acc.createdAt | date:'dd MMM yyyy') }}
                      </td>
                      <td class="text-right actions-cell">
                        @if (acc.kind === 'SYSTEM') {
                          <span class="system-protected-label">Protected</span>
                        } @else if (acc.status === 'CLOSED') {
                          <span class="closed-label">Closed (Terminal)</span>
                        } @else {
                          <div class="actions-group">
                            @if (acc.status === 'ACTIVE') {
                              <a
                                mat-stroked-button
                                class="action-btn"
                                [routerLink]="['/admin/branch-operations']"
                                [queryParams]="{ accountNumber: acc.accountNumber }"
                                aria-label="Branch deposit or withdrawal">
                                <mat-icon>point_of_sale</mat-icon> Branch Ops
                              </a>
                            }

                            @if (isAdmin()) {
                              @if (acc.status === 'ACTIVE') {
                                <button
                                  mat-stroked-button
                                  class="action-btn action-btn--freeze"
                                  (click)="openActionDialog(acc, 'FREEZE')"
                                  aria-label="Freeze account">
                                  <mat-icon>lock</mat-icon> Freeze
                                </button>
                              }

                              @if (acc.status === 'FROZEN') {
                                <button
                                  mat-stroked-button
                                  class="action-btn action-btn--unfreeze"
                                  (click)="openActionDialog(acc, 'UNFREEZE')"
                                  aria-label="Unfreeze account">
                                  <mat-icon>lock_open</mat-icon> Unfreeze
                                </button>
                              }

                              <button
                                mat-stroked-button
                                color="warn"
                                class="action-btn action-btn--close"
                                (click)="openActionDialog(acc, 'CLOSE')"
                                aria-label="Close account">
                                <mat-icon>cancel</mat-icon> Close
                              </button>
                            }
                          </div>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>

            <!-- Pagination -->
            @if (totalPages() > 1) {
              <nav class="admin-pagination" aria-label="Account list pagination">
                <button
                  mat-stroked-button
                  [disabled]="currentPage() === 0"
                  (click)="goToPage(currentPage() - 1)"
                  aria-label="Previous page">
                  <mat-icon>chevron_left</mat-icon> Previous
                </button>
                <span class="pagination-info">
                  Page {{ currentPage() + 1 }} of {{ totalPages() }}
                </span>
                <button
                  mat-stroked-button
                  [disabled]="currentPage() >= totalPages() - 1"
                  (click)="goToPage(currentPage() + 1)"
                  aria-label="Next page">
                  Next <mat-icon>chevron_right</mat-icon>
                </button>
              </nav>
            }
          </div>
        }
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .admin-page-container { padding: 0 0 var(--cb-space-xl); max-width: 1400px; margin: 0 auto; }
    .admin-filters-card { border-radius: var(--cb-radius-md); padding: var(--cb-space-md) var(--cb-space-lg); margin-bottom: var(--cb-space-lg); }
    .filters-row { display: flex; flex-wrap: wrap; gap: var(--cb-space-md); align-items: flex-end; }
    .search-wrap { position: relative; flex: 1; min-width: 240px; }
    .search-icon { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: var(--cb-ink-secondary); font-size: 20px; width: 20px; height: 20px; pointer-events: none; }
    .search-input { width: 100%; height: 40px; padding: 0 36px 0 38px; border: 1px solid var(--cb-border-strong); border-radius: var(--cb-radius-sm); background: var(--cb-pale-lilac); color: var(--cb-ink); font-family: var(--cb-font-sans); font-size: 13.5px; box-sizing: border-box; transition: border-color var(--cb-transition), box-shadow var(--cb-transition); }
    .search-input:focus { outline: none; border-color: var(--cb-primary); box-shadow: 0 0 0 3px rgba(27, 58, 99, 0.14); }
    .clear-search-btn { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); background: none; border: none; cursor: pointer; color: var(--cb-ink-secondary); padding: 4px; display: flex; align-items: center; }
    .clear-search-btn mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .filter-select-wrap { display: flex; flex-direction: column; gap: 4px; min-width: 130px; }
    .filter-label { font-size: 11.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: var(--cb-ink-muted); }
    .filter-select { height: 40px; padding: 0 12px; border: 1px solid var(--cb-border-strong); border-radius: var(--cb-radius-sm); background: var(--cb-pale-lilac); color: var(--cb-ink); font-family: var(--cb-font-sans); font-size: 13.5px; }
    .filter-select:focus { outline: none; border-color: var(--cb-primary); box-shadow: 0 0 0 3px rgba(27, 58, 99, 0.14); }
    .reset-filters-btn { height: 40px; }
    .table-card { background: var(--cb-surface); border: 1px solid var(--cb-border); border-radius: var(--cb-radius-lg); padding: var(--cb-space-lg); box-shadow: var(--cb-shadow-1); }
    .table-summary { font-size: 13px; color: var(--cb-ink-muted); margin-bottom: var(--cb-space-md); font-weight: 500; }
    .table-wrap { overflow-x: auto; border: 1px solid var(--cb-border); border-radius: var(--cb-radius-sm); }
    .ref-code { font-size: 12px; font-family: var(--cb-font-mono); background: var(--cb-pale-lilac); color: var(--cb-ink); padding: 2px 8px; border-radius: var(--cb-radius-xs); border: 1px solid var(--cb-border); }
    .font-500 { font-weight: 500; }
    .text-muted { color: var(--cb-ink-muted); font-size: 13.5px; }
    .text-right { text-align: right; }
    .cell-truncate { max-width: 180px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 13.5px; }
    .kind-chip { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
    .kind-chip--customer { background: var(--cb-pale-lilac); color: var(--cb-ink); }
    .kind-chip--system { background: var(--cb-mist-blue); color: var(--cb-deep-navy); }
    .actions-cell { white-space: nowrap; }
    .actions-group { display: inline-flex; gap: 8px; justify-content: flex-end; }
    .action-btn { height: 32px; padding: 0 12px; font-size: 12px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px; border-radius: var(--cb-radius-pill); }
    .action-btn mat-icon { font-size: 14px; width: 14px; height: 14px; }
    .action-btn--freeze { color: var(--cb-warning) !important; border-color: rgba(143, 92, 18, 0.35) !important; background: var(--cb-warning-bg) !important; }
    .action-btn--unfreeze { color: var(--cb-success) !important; border-color: rgba(21, 117, 87, 0.35) !important; background: var(--cb-success-bg) !important; }
    .system-protected-label { font-size: 12px; color: var(--cb-ink-muted); font-style: italic; }
    .closed-label { font-size: 12px; color: var(--cb-ink-muted); }
    .admin-pagination { display: flex; justify-content: center; align-items: center; gap: var(--cb-space-md); margin-top: var(--cb-space-lg); padding-top: var(--cb-space-md); border-top: 1px solid var(--cb-border); flex-wrap: wrap; }
    .pagination-info { font-size: 13px; color: var(--cb-ink-muted); }
    @media (max-width: 768px) {
      .filters-row { flex-direction: column; align-items: stretch; }
      .search-wrap, .filter-select-wrap { width: 100%; min-width: 0; }
      .table-card { padding: var(--cb-space-md); }
    }
  `],
})
export class AdminAccountsComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly notificationService = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly isAdmin = this.auth.isAdmin;

  readonly accounts = signal<AdminAccountItem[]>([]);
  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly totalElements = signal<number>(0);
  readonly totalPages = signal<number>(0);
  readonly currentPage = signal<number>(0);

  searchTerm = '';
  typeFilter = 'ALL';
  statusFilter = 'ALL';
  pageSize = 20;

  private readonly searchSubject = new Subject<string>();

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    this.searchTerm = qp.get('q') || '';
    this.typeFilter = qp.get('type') || 'ALL';
    this.statusFilter = qp.get('status') || 'ALL';
    const pageParam = qp.get('page');
    if (pageParam) {
      this.currentPage.set(Math.max(Number(pageParam), 0));
    }

    this.searchSubject
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(val => {
        this.searchTerm = val;
        this.currentPage.set(0);
        this.loadAccounts();
      });

    this.loadAccounts();
  }

  onSearchInput(val: string): void {
    this.searchTerm = val;
    this.searchSubject.next(val);
  }

  clearSearch(): void {
    this.searchTerm = '';
    this.searchSubject.next('');
  }

  onFilterChange(): void {
    this.currentPage.set(0);
    this.loadAccounts();
  }

  resetFilters(): void {
    this.searchTerm = '';
    this.typeFilter = 'ALL';
    this.statusFilter = 'ALL';
    this.currentPage.set(0);
    this.loadAccounts();
  }

  goToPage(p: number): void {
    this.currentPage.set(p);
    this.loadAccounts();
  }

  loadAccounts(): void {
    this.loading.set(true);
    this.error.set(null);
    this.syncUrl();

    this.adminService
      .getAccounts({
        q: this.searchTerm || undefined,
        type: this.typeFilter !== 'ALL' ? this.typeFilter : undefined,
        status: this.statusFilter !== 'ALL' ? this.statusFilter : undefined,
        page: this.currentPage(),
        size: this.pageSize,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: page => {
          this.accounts.set(page.content || page.items || []);
          this.totalElements.set(page.totalElements || 0);
          this.totalPages.set(page.totalPages || 0);
          this.loading.set(false);
        },
        error: err => {
          this.error.set(err.error?.message || err.message || 'Failed to search accounts');
          this.loading.set(false);
        },
      });
  }

  openActionDialog(acc: AdminAccountItem, action: AccountActionType): void {
    const dialogRef = this.dialog.open(AccountActionDialogComponent, {
      width: '460px',
      data: {
        accountId: acc.id,
        accountNumber: acc.accountNumber,
        customerName: acc.customerName,
        balance: acc.balance,
        action,
      },
    });

    dialogRef.afterClosed().subscribe(res => {
      if (res?.success) {
        const verb = action === 'FREEZE' ? 'frozen' : action === 'UNFREEZE' ? 'unfrozen' : 'closed';
        this.notificationService.success(`Account ${acc.accountNumber} successfully ${verb}.`);
        this.loadAccounts();
      }
    });
  }

  private syncUrl(): void {
    const qp: Record<string, string> = {
      page: String(this.currentPage()),
    };
    if (this.searchTerm) qp['q'] = this.searchTerm;
    if (this.typeFilter !== 'ALL') qp['type'] = this.typeFilter;
    if (this.statusFilter !== 'ALL') qp['status'] = this.statusFilter;
    this.router.navigate([], { queryParams: qp, replaceUrl: true });
  }
}
