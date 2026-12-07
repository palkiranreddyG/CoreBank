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
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { AdminService } from '../../../core/api/admin.service';
import { AdminCustomerItem } from '../../../core/api/admin.models';

@Component({
  selector: 'app-admin-customers',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    RouterLink,
    FormsModule,
    DatePipe,
    MatButtonModule,
    MatIconModule,
    PageHeaderComponent,
    StatusChipComponent,
    LoadingSkeletonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
  ],
  template: `
    <app-page-header
      eyebrow="Customer Registry"
      title="Customer Management"
      subtitle="Search, inspect, and audit retail customer profiles" />

    <div class="admin-page-container cb-page-enter">
      <!-- Search & Filter Controls -->
      <section class="cb-glass-subtle admin-filters-card" aria-label="Customer search filters">
        <div class="filters-row">
          <div class="search-wrap">
            <mat-icon class="search-icon" aria-hidden="true">search</mat-icon>
            <input
              type="text"
              class="search-input"
              placeholder="Search by name, email, or phone…"
              [ngModel]="searchTerm"
              (ngModelChange)="onSearchInput($event)"
              aria-label="Search customers" />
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
            <label for="statusFilter" class="filter-label">Status</label>
            <select
              id="statusFilter"
              class="filter-select"
              [(ngModel)]="statusFilter"
              (ngModelChange)="onFilterChange()">
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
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
          title="Failed to load customers"
          [message]="error()!"
          (retry)="loadCustomers()" />
      }

      @if (!loading() && !error()) {
        @if (customers().length === 0) {
          <app-empty-state
            icon="people_outline"
            title="No customers found"
            description="No customer records match your active search criteria or filters." />
        } @else {
          <div class="table-card">
            <div class="table-summary">
              Showing {{ customers().length }} of {{ totalElements() }} registered customers
            </div>

            <div class="table-wrap">
              <table class="cb-table" aria-label="Customers Table">
                <thead>
                  <tr>
                    <th scope="col" style="width: 70px">ID</th>
                    <th scope="col">Full Name</th>
                    <th scope="col">Email</th>
                    <th scope="col">Phone</th>
                    <th scope="col">Status</th>
                    <th scope="col" class="text-center">Accounts</th>
                    <th scope="col">Registered</th>
                    <th scope="col" class="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  @for (c of customers(); track c.id) {
                    <tr>
                      <td class="font-mono text-muted">#{{ c.id }}</td>
                      <td class="font-500">
                        <a [routerLink]="['/admin/customers', c.id]" class="customer-name-link">
                          {{ c.fullName }}
                        </a>
                      </td>
                      <td class="text-muted">{{ c.email }}</td>
                      <td class="text-muted font-mono">{{ c.phone }}</td>
                      <td>
                        <app-status-chip [status]="c.status" />
                      </td>
                      <td class="text-center">
                        <span class="count-pill">{{ c.accountCount }}</span>
                      </td>
                      <td class="text-muted">{{ c.createdAt | date:'dd MMM yyyy' }}</td>
                      <td class="text-right">
                        <a
                          mat-button
                          color="primary"
                          [routerLink]="['/admin/customers', c.id]"
                          class="action-view-btn"
                          aria-label="View customer details">
                          View &rarr;
                        </a>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>

            <!-- Pagination -->
            @if (totalPages() > 1) {
              <nav class="admin-pagination" aria-label="Customer list pagination">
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
    .filter-select-wrap { display: flex; flex-direction: column; gap: 4px; min-width: 140px; }
    .filter-label { font-size: 11.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: var(--cb-ink-muted); }
    .filter-select { height: 40px; padding: 0 12px; border: 1px solid var(--cb-border-strong); border-radius: var(--cb-radius-sm); background: var(--cb-pale-lilac); color: var(--cb-ink); font-family: var(--cb-font-sans); font-size: 13.5px; }
    .filter-select:focus { outline: none; border-color: var(--cb-primary); box-shadow: 0 0 0 3px rgba(27, 58, 99, 0.14); }
    .reset-filters-btn { height: 40px; }
    .table-card { background: var(--cb-surface); border: 1px solid var(--cb-border); border-radius: var(--cb-radius-lg); padding: var(--cb-space-lg); box-shadow: var(--cb-shadow-1); }
    .table-summary { font-size: 13px; color: var(--cb-ink-muted); margin-bottom: var(--cb-space-md); font-weight: 500; }
    .table-wrap { overflow-x: auto; border: 1px solid var(--cb-border); border-radius: var(--cb-radius-sm); }
    .font-mono { font-family: var(--cb-font-mono); font-size: 12.5px; }
    .font-500 { font-weight: 500; }
    .text-muted { color: var(--cb-ink-muted); font-size: 13.5px; }
    .text-center { text-align: center; }
    .text-right { text-align: right; }
    .customer-name-link { color: var(--cb-primary); text-decoration: none; font-weight: 600; font-size: 14px; }
    .customer-name-link:hover { text-decoration: underline; }
    .count-pill { display: inline-flex; align-items: center; justify-content: center; min-width: 26px; height: 22px; padding: 0 8px; border-radius: var(--cb-radius-full); background: var(--cb-pale-lilac); font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--cb-ink); border: 1px solid var(--cb-border); }
    .action-view-btn { height: 32px; padding: 0 10px; font-size: 13px; }
    .admin-pagination { display: flex; justify-content: center; align-items: center; gap: var(--cb-space-md); margin-top: var(--cb-space-lg); padding-top: var(--cb-space-md); border-top: 1px solid var(--cb-border); flex-wrap: wrap; }
    .pagination-info { font-size: 13px; color: var(--cb-ink-muted); }
    @media (max-width: 768px) {
      .filters-row { flex-direction: column; align-items: stretch; }
      .search-wrap, .filter-select-wrap { width: 100%; min-width: 0; }
      .table-card { padding: var(--cb-space-md); }
    }
  `],
})
export class AdminCustomersComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly customers = signal<AdminCustomerItem[]>([]);
  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);
  readonly totalElements = signal<number>(0);
  readonly totalPages = signal<number>(0);
  readonly currentPage = signal<number>(0);

  searchTerm = '';
  statusFilter = 'ALL';
  pageSize = 20;

  private readonly searchSubject = new Subject<string>();

  ngOnInit(): void {
    // Read URL query params
    const qp = this.route.snapshot.queryParamMap;
    this.searchTerm = qp.get('q') || '';
    this.statusFilter = qp.get('status') || 'ALL';
    const pageParam = qp.get('page');
    if (pageParam) {
      this.currentPage.set(Math.max(Number(pageParam), 0));
    }

    // Set up 300ms debounce for search input
    this.searchSubject
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(val => {
        this.searchTerm = val;
        this.currentPage.set(0);
        this.loadCustomers();
      });

    this.loadCustomers();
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
    this.loadCustomers();
  }

  resetFilters(): void {
    this.searchTerm = '';
    this.statusFilter = 'ALL';
    this.currentPage.set(0);
    this.loadCustomers();
  }

  goToPage(p: number): void {
    this.currentPage.set(p);
    this.loadCustomers();
  }

  loadCustomers(): void {
    this.loading.set(true);
    this.error.set(null);
    this.syncUrl();

    this.adminService
      .getCustomers({
        q: this.searchTerm || undefined,
        status: this.statusFilter !== 'ALL' ? this.statusFilter : undefined,
        page: this.currentPage(),
        size: this.pageSize,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: page => {
          this.customers.set(page.content || page.items || []);
          this.totalElements.set(page.totalElements || 0);
          this.totalPages.set(page.totalPages || 0);
          this.loading.set(false);
        },
        error: err => {
          this.error.set(err.error?.message || err.message || 'Failed to search customers');
          this.loading.set(false);
        },
      });
  }

  private syncUrl(): void {
    const qp: Record<string, string> = {
      page: String(this.currentPage()),
    };
    if (this.searchTerm) qp['q'] = this.searchTerm;
    if (this.statusFilter !== 'ALL') qp['status'] = this.statusFilter;
    this.router.navigate([], { queryParams: qp, replaceUrl: true });
  }
}
