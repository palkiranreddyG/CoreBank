import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  OnInit,
  DestroyRef,
} from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { AdminService } from '../../../core/api/admin.service';
import { AdminCustomerDetail } from '../../../core/api/admin.models';

@Component({
  selector: 'app-admin-customer-detail',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    RouterLink,
    DatePipe,
    MatButtonModule,
    MatIconModule,
    PageHeaderComponent,
    StatusChipComponent,
    LoadingSkeletonComponent,
    ErrorStateComponent,
    EmptyStateComponent,
    MoneyPipe,
  ],
  template: `
    <app-page-header
      eyebrow="Customer Management"
      [title]="customer() ? customer()!.fullName : 'Customer Details'"
      subtitle="Comprehensive profile and account holdings audit" />

    <div class="admin-detail-wrap cb-page-enter cb-stagger">
      <!-- Back Link -->
      <div class="back-nav">
        <a routerLink="/admin/customers" class="back-link">
          <mat-icon>arrow_back</mat-icon> Back to Customers
        </a>
      </div>

      @if (loading()) {
        <app-loading-skeleton type="card" [rows]="4" />
      }

      @if (!loading() && error()) {
        <app-error-state
          title="Could not load customer details"
          [message]="error()!"
          (retry)="loadCustomer()" />
      }

      @if (!loading() && !error() && customer(); as c) {
        <!-- Profile Overview Card -->
        <section class="detail-card" aria-label="Customer Profile Details">
          <div class="detail-card__header">
            <div class="customer-title-row">
              <h2 class="customer-name">{{ c.fullName }}</h2>
              <app-status-chip [status]="c.status" />
            </div>
            <span class="customer-id-tag">Customer #{{ c.id }}</span>
          </div>

          <div class="info-grid">
            <div class="info-item">
              <span class="info-label">Email Address</span>
              <span class="info-value">{{ c.email }}</span>
            </div>
            <div class="info-item">
              <span class="info-label">Phone Number</span>
              <span class="info-value font-mono">{{ c.phone }}</span>
            </div>
            <div class="info-item">
              <span class="info-label">Date of Birth</span>
              <span class="info-value">{{ c.dateOfBirth ? (c.dateOfBirth | date:'dd MMM yyyy') : '—' }}</span>
            </div>
            <div class="info-item">
              <span class="info-label">Residential Address</span>
              <span class="info-value">{{ c.address || '—' }}</span>
            </div>
            <div class="info-item">
              <span class="info-label">Member Since</span>
              <span class="info-value">{{ c.createdAt | date:'dd MMM yyyy, HH:mm' }}</span>
            </div>
            <div class="info-item">
              <span class="info-label">Last Updated</span>
              <span class="info-value">{{ c.updatedAt ? (c.updatedAt | date:'dd MMM yyyy, HH:mm') : '—' }}</span>
            </div>
          </div>
        </section>

        <!-- Customer Accounts Card -->
        <section class="detail-card" aria-label="Associated Bank Accounts">
          <div class="detail-card__header">
            <h3 class="section-title">Associated Bank Accounts ({{ c.accounts.length }})</h3>
          </div>

          @if (c.accounts.length === 0) {
            <app-empty-state
              icon="account_balance"
              title="No accounts open"
              description="This customer does not currently hold any deposit or current accounts." />
          } @else {
            <div class="table-wrap">
              <table class="cb-table" aria-label="Customer Accounts Table">
                <thead>
                  <tr>
                    <th scope="col">Account Number</th>
                    <th scope="col">Kind</th>
                    <th scope="col">Type</th>
                    <th scope="col">Status</th>
                    <th scope="col" class="text-right">Balance</th>
                    <th scope="col">Created Date</th>
                    <th scope="col">Last Transaction</th>
                  </tr>
                </thead>
                <tbody>
                  @for (acc of c.accounts; track acc.id) {
                    <tr>
                      <td><code class="ref-code">{{ acc.accountNumber }}</code></td>
                      <td>
                        <span class="kind-chip kind-chip--{{ acc.kind.toLowerCase() }}">{{ acc.kind }}</span>
                      </td>
                      <td class="font-500">{{ acc.type }}</td>
                      <td>
                        <app-status-chip [status]="acc.status" />
                      </td>
                      <td class="text-right cb-tabular font-500">{{ acc.balance | money }}</td>
                      <td class="text-muted">{{ acc.createdAt | date:'dd MMM yyyy' }}</td>
                      <td class="text-muted">
                        {{ acc.lastTransactionAt ? (acc.lastTransactionAt | date:'dd MMM yyyy, HH:mm') : 'Never' }}
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .admin-detail-wrap { padding: 0 0 var(--cb-space-xl); max-width: 1200px; margin: 0 auto; display: flex; flex-direction: column; gap: var(--cb-space-xl); }
    .back-nav { margin-bottom: -8px; }
    .back-link { display: inline-flex; align-items: center; gap: 6px; color: var(--cb-primary); text-decoration: none; font-size: 13.5px; font-weight: 600; }
    .back-link:hover { text-decoration: underline; }
    .back-link mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .detail-card { background: var(--cb-surface); border: 1px solid var(--cb-border); border-radius: var(--cb-radius-lg); padding: var(--cb-space-xl); box-shadow: var(--cb-shadow-1); }
    .detail-card__header { display: flex; justify-content: space-between; align-items: center; margin-bottom: var(--cb-space-lg); padding-bottom: var(--cb-space-md); border-bottom: 1px solid var(--cb-border); flex-wrap: wrap; gap: var(--cb-space-sm); }
    .customer-title-row { display: flex; align-items: center; gap: var(--cb-space-md); flex-wrap: wrap; }
    .customer-name { font-family: var(--cb-font-display); font-size: 22px; font-weight: 500; letter-spacing: -0.015em; color: var(--cb-ink); margin: 0; }
    .customer-id-tag { font-family: var(--cb-font-mono); font-size: 12px; color: var(--cb-ink-secondary); background: var(--cb-pale-lilac); padding: 4px 10px; border-radius: var(--cb-radius-xs); border: 1px solid var(--cb-border); }
    .section-title { font-family: var(--cb-font-display); font-size: 22px; font-weight: 500; letter-spacing: -0.015em; color: var(--cb-ink); margin: 0; }
    .info-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: var(--cb-space-lg); }
    .info-item { display: flex; flex-direction: column; gap: 4px; }
    .info-label { font-size: 11.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: var(--cb-ink-muted); }
    .info-value { font-size: 15px; color: var(--cb-ink); word-break: break-word; }
    .font-mono { font-family: var(--cb-font-mono); font-size: 13.5px; }
    .font-500 { font-weight: 500; }
    .text-muted { color: var(--cb-ink-muted); font-size: 13.5px; }
    .text-right { text-align: right; }
    .ref-code { font-size: 12px; font-family: var(--cb-font-mono); background: var(--cb-pale-lilac); color: var(--cb-ink); padding: 2px 6px; border-radius: var(--cb-radius-xs); border: 1px solid var(--cb-border); }
    .kind-chip { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
    .kind-chip--customer { background: var(--cb-pale-lilac); color: var(--cb-ink); }
    .kind-chip--system { background: var(--cb-mist-blue); color: var(--cb-deep-navy); }
    .table-wrap { overflow-x: auto; border: 1px solid var(--cb-border); border-radius: var(--cb-radius-sm); }
    @media (max-width: 600px) { .detail-card { padding: var(--cb-space-lg); } }
  `],
})
export class AdminCustomerDetailComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly customer = signal<AdminCustomerDetail | null>(null);
  readonly loading = signal<boolean>(true);
  readonly error = signal<string | null>(null);

  customerId = 0;

  ngOnInit(): void {
    const idParam = this.route.snapshot.paramMap.get('id');
    this.customerId = Number(idParam);
    this.loadCustomer();
  }

  loadCustomer(): void {
    if (!this.customerId) {
      this.error.set('Invalid customer identifier.');
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    this.error.set(null);

    this.adminService
      .getCustomerById(this.customerId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: data => {
          this.customer.set(data);
          this.loading.set(false);
        },
        error: err => {
          this.error.set(err.error?.message || err.message || 'Customer profile not found.');
          this.loading.set(false);
        },
      });
  }
}
