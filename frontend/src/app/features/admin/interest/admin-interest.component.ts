import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  OnInit,
} from '@angular/core';
import { FormsModule, ReactiveFormsModule, FormBuilder, Validators, AbstractControl, ValidationErrors } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { MatDialog } from '@angular/material/dialog';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { AdminService } from '../../../core/api/admin.service';
import {
  InterestReportResponse,
  InterestReportItem,
  InterestConfigResponse,
  InterestRunResult,
} from '../../../core/api/admin.models';

function todayOrLaterValidator(control: AbstractControl): ValidationErrors | null {
  if (!control.value) return null;
  const today = new Date().toISOString().split('T')[0];
  return control.value >= today ? null : { pastDate: true };
}

@Component({
  selector: 'app-admin-interest',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatTableModule,
    MatTabsModule,
    PageHeaderComponent,
    LoadingSkeletonComponent,
    ErrorStateComponent,
  ],
  template: `
    <div class="cb-page-enter">
    <app-page-header eyebrow="Admin" title="Interest Management" subtitle="Configure rates, run monthly accruals, and view reports" />

    <div class="cb-interest-note cb-glass-subtle">
      <mat-icon>info</mat-icon>
      <span>Interest uses the <strong>average daily balance</strong> method: total of each day's end-of-day balance ÷ days in month × annual rate ÷ 12. Rounded once to 2 decimal places. Safe to re-run — accounts already credited are skipped.</span>
    </div>

    <mat-tab-group animationDuration="150ms">

      <!-- TAB: Rate Config -->
      <mat-tab label="Interest Rate">
        <div class="cb-tab-content">
          @if (configLoading()) {
            <app-loading-skeleton [rows]="4" />
          } @else if (configError()) {
            <app-error-state [message]="configError()!" (retry)="loadConfigs()" />
          } @else {
            @if (configs().length > 0) {
              <div class="cb-current-rate">
                <span class="cb-label">Current annual rate</span>
                <span class="cb-rate-value cb-tabular">{{ configs()[0].annualRate }}%</span>
                <span class="cb-label">Effective from {{ configs()[0].effectiveFrom | date:'dd MMM yyyy' }}</span>
              </div>
            }

            <div class="cb-rate-history">
              <h3 class="cb-section-label">Rate History</h3>
              <div class="cb-table-wrapper">
              <table mat-table [dataSource]="configs()" class="cb-admin-table cb-admin-table--compact">
                <ng-container matColumnDef="effectiveFrom">
                  <th mat-header-cell *matHeaderCellDef>Effective From</th>
                  <td mat-cell *matCellDef="let c">{{ c.effectiveFrom | date:'dd MMM yyyy' }}</td>
                </ng-container>
                <ng-container matColumnDef="annualRate">
                  <th mat-header-cell *matHeaderCellDef class="cb-col-right">Annual Rate</th>
                  <td mat-cell *matCellDef="let c" class="cb-col-right cb-tabular">{{ c.annualRate }}%</td>
                </ng-container>
                <ng-container matColumnDef="createdAt">
                  <th mat-header-cell *matHeaderCellDef>Created</th>
                  <td mat-cell *matCellDef="let c">{{ c.createdAt | date:'dd MMM yyyy' }}</td>
                </ng-container>
                <tr mat-header-row *matHeaderRowDef="configColumns"></tr>
                <tr mat-row *matRowDef="let row; columns: configColumns;"></tr>
              </table>
              </div>
            </div>

            <div class="cb-set-rate-form">
              <h3 class="cb-section-label">Set New Rate</h3>
              <form [formGroup]="rateForm" (ngSubmit)="submitRate()" class="cb-form-row">
                <mat-form-field appearance="outline">
                  <mat-label>Annual Rate (%)</mat-label>
                  <input matInput type="number" step="0.01" formControlName="annualRate" placeholder="e.g. 4.5" />
                  @if (rateForm.get('annualRate')?.errors?.['required'] && rateForm.get('annualRate')?.touched) {
                    <mat-error>Rate is required</mat-error>
                  }
                  @if (rateForm.get('annualRate')?.errors?.['min'] || rateForm.get('annualRate')?.errors?.['max']) {
                    <mat-error>Rate must be 0–100</mat-error>
                  }
                </mat-form-field>

                <mat-form-field appearance="outline">
                  <mat-label>Effective From</mat-label>
                  <input matInput type="date" formControlName="effectiveFrom" />
                  @if (rateForm.get('effectiveFrom')?.errors?.['required'] && rateForm.get('effectiveFrom')?.touched) {
                    <mat-error>Date is required</mat-error>
                  }
                  @if (rateForm.get('effectiveFrom')?.errors?.['pastDate']) {
                    <mat-error>Date must be today or later</mat-error>
                  }
                </mat-form-field>

                <button mat-flat-button color="primary" type="submit" [disabled]="rateForm.invalid || rateSubmitting()">
                  @if (rateSubmitting()) { Saving… } @else { Set Rate }
                </button>
              </form>

              @if (rateSuccess()) {
                <div class="cb-success-banner" role="status">Rate updated successfully.</div>
              }
              @if (rateError()) {
                <div class="cb-error-banner" role="alert">{{ rateError() }}</div>
              }
            </div>
          }
        </div>
      </mat-tab>

      <!-- TAB: Run Interest -->
      <mat-tab label="Run Interest">
        <div class="cb-tab-content">
          <p class="cb-hint">Select a past month to run interest accrual. Current and future months are not permitted.</p>
          <div class="cb-form-row">
            <mat-form-field appearance="outline">
              <mat-label>Month (yyyy-MM)</mat-label>
              <input matInput type="month" [(ngModel)]="runMonth" [max]="lastMonth()" />
            </mat-form-field>
            <button mat-flat-button color="accent" (click)="confirmRun()" [disabled]="!runMonth || runMonth >= currentMonth() || running()">
              @if (running()) { Running… } @else { Run Interest }
            </button>
          </div>

          @if (runResult()) {
            <div class="cb-run-result">
              <h3 class="cb-section-label">Run Result — {{ lastRunMonth() }}</h3>
              <div class="cb-stat-row">
                <div class="cb-mini-stat"><span class="cb-mini-stat__label">Processed</span><span class="cb-mini-stat__value cb-tabular">{{ runResult()!.processed }}</span></div>
                <div class="cb-mini-stat"><span class="cb-mini-stat__label">Credited</span><span class="cb-mini-stat__value cb-tabular cb-credit">{{ runResult()!.credited }}</span></div>
                <div class="cb-mini-stat"><span class="cb-mini-stat__label">Skipped</span><span class="cb-mini-stat__value cb-tabular">{{ runResult()!.skipped }}</span></div>
                <div class="cb-mini-stat"><span class="cb-mini-stat__label">Failed</span><span class="cb-mini-stat__value cb-tabular cb-debit">{{ runResult()!.failed }}</span></div>
                <div class="cb-mini-stat"><span class="cb-mini-stat__label">Total Interest</span><span class="cb-mini-stat__value cb-tabular cb-credit">{{ runResult()!.totalInterest | currency:'INR':'symbol':'1.2-2' }}</span></div>
              </div>
            </div>
          }
          @if (runError()) {
            <div class="cb-error-banner" role="alert">{{ runError() }}</div>
          }
        </div>
      </mat-tab>

      <!-- TAB: Report -->
      <mat-tab label="Monthly Report">
        <div class="cb-tab-content">
          <div class="cb-form-row">
            <mat-form-field appearance="outline">
              <mat-label>Month (yyyy-MM)</mat-label>
              <input matInput type="month" [(ngModel)]="reportMonth" />
            </mat-form-field>
            <button mat-flat-button color="primary" (click)="loadReport()" [disabled]="!reportMonth || reportLoading()">
              Load Report
            </button>
          </div>

          @if (reportLoading()) {
            <app-loading-skeleton [rows]="6" />
          } @else if (reportError()) {
            <app-error-state [message]="reportError()!" (retry)="loadReport()" />
          } @else if (report()) {
            <div class="cb-report-totals">
              <span>Credited: <strong>{{ report()!.totals?.creditedCount ?? report()!.creditedCount ?? 0 }}</strong></span>
              <span>Skipped: <strong>{{ report()!.totals?.skippedCount ?? report()!.skippedCount ?? 0 }}</strong></span>
              <span>Failed: <strong>{{ report()!.totals?.failedCount ?? report()!.failedCount ?? 0 }}</strong></span>
              <span>Total Interest: <strong class="cb-tabular">{{ (report()!.totals?.totalInterest ?? report()!.totalInterest ?? 0) | currency:'INR':'symbol':'1.2-2' }}</strong></span>
            </div>
            <div class="cb-table-wrapper">
            <table mat-table [dataSource]="reportItems()" class="cb-admin-table">
              <ng-container matColumnDef="accountNumber">
                <th mat-header-cell *matHeaderCellDef>Account</th>
                <td mat-cell *matCellDef="let r" class="cb-mono">{{ r.accountNumber ?? r.account }}</td>
              </ng-container>
              <ng-container matColumnDef="averageDailyBalance">
                <th mat-header-cell *matHeaderCellDef class="cb-col-right">Avg Daily Balance</th>
                <td mat-cell *matCellDef="let r" class="cb-col-right cb-tabular">{{ r.averageDailyBalance | currency:'INR':'symbol':'1.2-2' }}</td>
              </ng-container>
              <ng-container matColumnDef="rate">
                <th mat-header-cell *matHeaderCellDef class="cb-col-right">Rate</th>
                <td mat-cell *matCellDef="let r" class="cb-col-right cb-tabular">{{ r.rate }}%</td>
              </ng-container>
              <ng-container matColumnDef="interestAmount">
                <th mat-header-cell *matHeaderCellDef class="cb-col-right">Interest</th>
                <td mat-cell *matCellDef="let r" class="cb-col-right cb-tabular cb-credit">{{ r.interestAmount | currency:'INR':'symbol':'1.2-2' }}</td>
              </ng-container>
              <ng-container matColumnDef="status">
                <th mat-header-cell *matHeaderCellDef>Status</th>
                <td mat-cell *matCellDef="let r">
                  <span class="cb-status-pill cb-status-pill--{{ r.status | lowercase }}">{{ r.status }}</span>
                </td>
              </ng-container>
              <ng-container matColumnDef="failureReason">
                <th mat-header-cell *matHeaderCellDef>Failure Reason</th>
                <td mat-cell *matCellDef="let r">{{ r.failureReason ?? '—' }}</td>
              </ng-container>
              <tr mat-header-row *matHeaderRowDef="reportColumns"></tr>
              <tr mat-row *matRowDef="let row; columns: reportColumns;"></tr>
            </table>
            </div>
          }
        </div>
      </mat-tab>
    </mat-tab-group>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .cb-interest-note { display:flex; align-items:flex-start; gap:10px; padding:14px 18px; border-left:4px solid var(--cb-primary); border-radius:var(--cb-radius-md); margin-bottom:24px; font-size:13.5px; line-height:1.5; color:var(--cb-ink); }
    .cb-interest-note mat-icon { font-size:20px; width:20px; height:20px; color:var(--cb-primary); flex-shrink:0; margin-top:2px; }
    .cb-tab-content { padding:24px 0; }
    .cb-current-rate { display:flex; align-items:baseline; gap:16px; flex-wrap:wrap; margin-bottom:24px; padding:20px 24px; background:var(--cb-surface); border:1px solid var(--cb-border); border-radius:var(--cb-radius-md); box-shadow:var(--cb-shadow-1); }
    .cb-rate-value { font-family:var(--cb-font-display); font-size:44px; line-height:1.05; letter-spacing:-0.02em; font-weight:500; color:var(--cb-deep-navy); font-variant-numeric:tabular-nums; }
    .cb-label { font-size:11.5px; font-weight:600; text-transform:uppercase; letter-spacing:0.08em; color:var(--cb-ink-muted); }
    .cb-section-label { font-family:var(--cb-font-display); font-size:22px; font-weight:500; letter-spacing:-0.015em; color:var(--cb-ink); margin:0 0 12px; }
    .cb-form-row { display:flex; align-items:flex-start; gap:16px; flex-wrap:wrap; margin-bottom:24px; }
    .cb-set-rate-form { background:var(--cb-surface); border:1px solid var(--cb-border); border-radius:var(--cb-radius-md); padding:20px 24px; box-shadow:var(--cb-shadow-1); }
    .cb-run-result { margin-top:16px; padding:20px 24px; background:var(--cb-surface); border:1px solid var(--cb-border); border-radius:var(--cb-radius-md); box-shadow:var(--cb-shadow-1); }
    .cb-stat-row { display:grid; grid-template-columns:repeat(auto-fit, minmax(130px, 1fr)); gap:16px; margin-top:12px; }
    .cb-mini-stat { display:flex; flex-direction:column; gap:4px; padding:12px 14px; background:var(--cb-pale-lilac); border:1px solid var(--cb-border); border-radius:var(--cb-radius-sm); }
    .cb-mini-stat__label { font-size:11.5px; font-weight:600; text-transform:uppercase; letter-spacing:0.08em; color:var(--cb-ink-muted); }
    .cb-mini-stat__value { font-family:var(--cb-font-display); font-size:22px; font-weight:500; color:var(--cb-ink); }
    .cb-report-totals { display:flex; gap:24px; flex-wrap:wrap; padding:14px 18px; background:var(--cb-surface); border:1px solid var(--cb-border); border-radius:var(--cb-radius-md); box-shadow:var(--cb-shadow-1); margin-bottom:16px; font-size:14px; color:var(--cb-ink); }
    .cb-success-banner { margin-top:12px; padding:12px 16px; background:var(--cb-success-bg); color:var(--cb-success); border:1px solid rgba(21,117,87,0.28); border-radius:var(--cb-radius-sm); font-size:13.5px; }
    .cb-error-banner { margin-top:12px; padding:12px 16px; background:var(--cb-error-bg); color:var(--cb-error); border:1px solid rgba(179,38,30,0.28); border-radius:var(--cb-radius-sm); font-size:13.5px; }
    .cb-hint { font-size:13.5px; color:var(--cb-ink-muted); margin-bottom:16px; }
    .cb-rate-history { margin-bottom:32px; }
  `],
})
export class AdminInterestComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly dialog = inject(MatDialog);
  private readonly fb = inject(FormBuilder);

  configs = signal<InterestConfigResponse[]>([]);
  configLoading = signal(false);
  configError = signal<string | null>(null);
  rateSubmitting = signal(false);
  rateSuccess = signal(false);
  rateError = signal<string | null>(null);

  runMonth = '';
  running = signal(false);
  runResult = signal<InterestRunResult | null>(null);
  runError = signal<string | null>(null);
  lastRunMonth = signal('');

  reportMonth = '';
  report = signal<InterestReportResponse | null>(null);
  reportLoading = signal(false);
  reportError = signal<string | null>(null);

  readonly configColumns = ['effectiveFrom', 'annualRate', 'createdAt'];
  readonly reportColumns = ['accountNumber', 'averageDailyBalance', 'rate', 'interestAmount', 'status', 'failureReason'];

  rateForm = this.fb.group({
    annualRate: [null as number | null, [Validators.required, Validators.min(0), Validators.max(100)]],
    effectiveFrom: ['', [Validators.required, todayOrLaterValidator]],
  });

  reportItems() {
    const r = this.report();
    return r ? (r.accruals ?? r.items ?? []) : [];
  }

  currentMonth(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  lastMonth(): string {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  ngOnInit(): void {
    this.loadConfigs();
  }

  loadConfigs(): void {
    this.configLoading.set(true);
    this.configError.set(null);
    this.adminService.getInterestConfigs().subscribe({
      next: (list) => { this.configs.set(list); this.configLoading.set(false); },
      error: (err: { message?: string }) => { this.configError.set(err?.message ?? 'Failed to load configs'); this.configLoading.set(false); },
    });
  }

  submitRate(): void {
    if (this.rateForm.invalid) return;
    this.rateSubmitting.set(true);
    this.rateSuccess.set(false);
    this.rateError.set(null);
    const { annualRate, effectiveFrom } = this.rateForm.value;
    this.adminService.setInterestConfig({ annualRate: annualRate!, effectiveFrom: effectiveFrom! }).subscribe({
      next: () => {
        this.rateSubmitting.set(false);
        this.rateSuccess.set(true);
        this.rateForm.reset();
        this.loadConfigs();
      },
      error: (err: { message?: string }) => {
        this.rateError.set(err?.message ?? 'Failed to set rate');
        this.rateSubmitting.set(false);
      },
    });
  }

  confirmRun(): void {
    const data: ConfirmDialogData = {
      title: 'Run Interest Accrual',
      message: `Run interest for ${this.runMonth}? Accounts already credited will be skipped. This cannot be undone.`,
      confirmLabel: 'Run',
      destructive: false,
    };
    this.dialog.open(ConfirmDialogComponent, { data, width: '400px' }).afterClosed().subscribe(confirmed => {
      if (confirmed) this.runInterest();
    });
  }

  runInterest(): void {
    this.running.set(true);
    this.runResult.set(null);
    this.runError.set(null);
    this.lastRunMonth.set(this.runMonth);
    this.adminService.runInterest({ month: this.runMonth }).subscribe({
      next: (result) => { this.runResult.set(result); this.running.set(false); },
      error: (err: { message?: string }) => { this.runError.set(err?.message ?? 'Failed to run interest'); this.running.set(false); },
    });
  }

  loadReport(): void {
    if (!this.reportMonth) return;
    this.reportLoading.set(true);
    this.reportError.set(null);
    this.report.set(null);
    this.adminService.getInterestReport(this.reportMonth).subscribe({
      next: (r) => { this.report.set(r); this.reportLoading.set(false); },
      error: (err: { message?: string }) => { this.reportError.set(err?.message ?? 'Failed to load report'); this.reportLoading.set(false); },
    });
  }
}
