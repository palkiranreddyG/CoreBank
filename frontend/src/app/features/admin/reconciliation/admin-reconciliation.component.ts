import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { AdminService } from '../../../core/api/admin.service';
import { ReconciliationResponse } from '../../../core/api/admin.models';

@Component({
  selector: 'app-admin-reconciliation',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    MatButtonModule,
    MatIconModule,
    PageHeaderComponent,
    LoadingSkeletonComponent,
    ErrorStateComponent,
  ],
  template: `
    <div class="cb-page-enter cb-stagger">
    <app-page-header eyebrow="Admin" title="Reconciliation" subtitle="Verify double-entry ledger invariants" />

    <section class="cb-card cb-recon-panel">
      <p class="cb-recon-note">
        Reconciliation verifies that the sum of all account balances equals the sum of all ledger entry amounts (net zero), every transaction has balanced debit and credit legs, and the system ledger is internally consistent.
      </p>

      <div class="cb-recon-actions">
        <button mat-flat-button color="primary" (click)="runReconciliation()" [disabled]="loading()">
          <mat-icon>sync</mat-icon>
          {{ loading() ? 'Running…' : 'Run Reconciliation' }}
        </button>
        @if (lastRunAt()) {
          <span class="cb-last-run">Last run: {{ lastRunAt() | date:'dd MMM yyyy, HH:mm:ss' }}</span>
        }
      </div>
    </section>

    @if (loading()) {
      <app-loading-skeleton [rows]="4" />
    } @else if (error()) {
      <app-error-state [message]="error()!" (retry)="runReconciliation()" />
    } @else if (result()) {
      <div class="cb-recon-banner cb-recon-banner--{{ result()!.status | lowercase }}" role="status">
        <mat-icon>{{ result()!.status === 'OK' ? 'check_circle' : 'error' }}</mat-icon>
        <div>
          <div class="cb-recon-banner__status">{{ result()!.status === 'OK' ? 'All Checks Passed' : 'Mismatches Detected' }}</div>
          <div class="cb-recon-banner__meta">
            {{ result()!.accountsChecked }} accounts checked &bull; {{ result()!.transactionsChecked }} transactions checked
          </div>
        </div>
      </div>

      @if (result()!.mismatches && result()!.mismatches.length > 0) {
        <div class="cb-mismatch-list">
          <h3 class="cb-section-label">Mismatches ({{ result()!.mismatches.length }})</h3>
          <ul>
            @for (m of result()!.mismatches; track m) {
              <li class="cb-mismatch-item">{{ m }}</li>
            }
          </ul>
        </div>
      }
    }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .cb-recon-panel { max-width: 780px; margin-bottom: var(--cb-space-lg); }
    .cb-recon-note { font-size:15px; color:var(--cb-ink-secondary); max-width:720px; line-height:1.6; margin:0 0 20px; }
    .cb-recon-actions { display:flex; align-items:center; gap:16px; flex-wrap:wrap; }
    .cb-last-run { font-size:13px; color:var(--cb-ink-muted); }
    .cb-recon-banner { display:flex; align-items:flex-start; gap:14px; padding:18px 22px; border-radius:var(--cb-radius-md); margin-bottom:24px; max-width:780px; box-shadow:var(--cb-shadow-1); }
    .cb-recon-banner--ok { background:var(--cb-success-bg); color:var(--cb-success); border:1px solid rgba(21, 117, 87, 0.28); }
    .cb-recon-banner--mismatch { background:var(--cb-error-bg); color:var(--cb-error); border:1px solid rgba(179, 38, 30, 0.28); }
    .cb-recon-banner mat-icon { font-size:28px; width:28px; height:28px; flex-shrink:0; }
    .cb-recon-banner__status { font-family:var(--cb-font-display); font-size:22px; font-weight:500; letter-spacing:-0.015em; }
    .cb-recon-banner__meta { font-size:13.5px; margin-top:4px; opacity:.92; }
    .cb-mismatch-list { max-width:780px; padding:18px 22px; background:var(--cb-error-bg); border:1px solid rgba(179, 38, 30, 0.28); border-radius:var(--cb-radius-md); }
    .cb-section-label { font-size:14px; font-weight:600; margin:0 0 12px; color:var(--cb-error); }
    .cb-mismatch-item { font-size:13px; font-family:var(--cb-font-mono); color:var(--cb-error); padding:4px 0; }
  `],
})
export class AdminReconciliationComponent {
  private readonly adminService = inject(AdminService);

  result = signal<ReconciliationResponse | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);
  lastRunAt = signal<Date | null>(null);

  runReconciliation(): void {
    this.loading.set(true);
    this.error.set(null);
    this.result.set(null);
    this.adminService.runReconciliation().subscribe({
      next: (r) => {
        this.result.set(r);
        this.lastRunAt.set(new Date());
        this.loading.set(false);
      },
      error: (err: { message?: string }) => {
        this.error.set(err?.message ?? 'Reconciliation failed');
        this.loading.set(false);
      },
    });
  }
}
