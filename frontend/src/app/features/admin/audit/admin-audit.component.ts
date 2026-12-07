import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  OnInit,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { Subject } from 'rxjs';
import { debounceTime } from 'rxjs/operators';
import { CommonModule } from '@angular/common';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTable, MatTableModule } from '@angular/material/table';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { AdminService } from '../../../core/api/admin.service';
import { AdminAuditItem, AdminPage } from '../../../core/api/admin.models';

@Component({
  selector: 'app-admin-audit',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    MatFormFieldModule,
    MatInputModule,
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
      <app-page-header eyebrow="Admin" title="Audit Log" subtitle="Append-only record of all administrative and system actions" />

      <div class="cb-filter-panel">
        <div class="cb-filter-row" style="margin-bottom: 0;">
      <mat-form-field appearance="outline" class="cb-filter-field">
        <mat-label>Actor User ID</mat-label>
        <input matInput type="number" [(ngModel)]="actor" (ngModelChange)="onActorInput($event)" placeholder="User ID" />
      </mat-form-field>

      <mat-form-field appearance="outline" class="cb-filter-field">
        <mat-label>Action</mat-label>
        <input matInput [(ngModel)]="action" (ngModelChange)="onActionInput($event)" placeholder="e.g. FREEZE_ACCOUNT" />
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
      <app-error-state [message]="error()!" (retry)="loadAuditLogs()" />
    } @else if (auditLogs().length === 0) {
      <app-empty-state icon="policy" title="No audit records found" description="Adjust your filters to see results." />
    } @else {
      <div class="cb-table-wrapper">
        <table mat-table [dataSource]="auditLogs()" [multiTemplateDataRows]="true" class="cb-admin-table">
          <ng-container matColumnDef="createdAt">
            <th mat-header-cell *matHeaderCellDef>Time</th>
            <td mat-cell *matCellDef="let log">{{ log.createdAt | date:'dd MMM yyyy, HH:mm:ss' }}</td>
          </ng-container>
          <ng-container matColumnDef="actorUserId">
            <th mat-header-cell *matHeaderCellDef>Actor</th>
            <td mat-cell *matCellDef="let log" class="cb-mono">{{ log.actorUserId }}</td>
          </ng-container>
          <ng-container matColumnDef="action">
            <th mat-header-cell *matHeaderCellDef>Action</th>
            <td mat-cell *matCellDef="let log">
              <span class="cb-action-badge">{{ log.action }}</span>
            </td>
          </ng-container>
          <ng-container matColumnDef="entityType">
            <th mat-header-cell *matHeaderCellDef>Entity</th>
            <td mat-cell *matCellDef="let log">{{ log.entityType ?? '—' }} {{ log.entityId ? '#' + log.entityId : '' }}</td>
          </ng-container>
          <ng-container matColumnDef="correlationId">
            <th mat-header-cell *matHeaderCellDef>Correlation ID</th>
            <td mat-cell *matCellDef="let log" class="cb-mono cb-muted">{{ log.correlationId ?? '—' }}</td>
          </ng-container>
          <ng-container matColumnDef="expand">
            <th mat-header-cell *matHeaderCellDef></th>
            <td mat-cell *matCellDef="let log">
              <button mat-icon-button (click)="toggleDetails(log.id)" [attr.aria-expanded]="expandedId() === log.id" aria-label="Toggle details">
                <mat-icon>{{ expandedId() === log.id ? 'expand_less' : 'expand_more' }}</mat-icon>
              </button>
            </td>
          </ng-container>

          <ng-container matColumnDef="details">
            <td mat-cell *matCellDef="let log" [attr.colspan]="columns.length" class="cb-details-cell">
              @if (expandedId() === log.id) {
                <div class="cb-json-details" role="region" aria-label="Audit details">
                  <pre>{{ formatDetails(log.details) }}</pre>
                </div>
              }
            </td>
          </ng-container>

          <tr mat-header-row *matHeaderRowDef="columns"></tr>
          <tr mat-row *matRowDef="let row; columns: columns;" class="cb-audit-row"></tr>
          <tr mat-row *matRowDef="let row; columns: ['details']; when: isExpanded" class="cb-details-row"></tr>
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
    .cb-action-badge { font-size: 11.5px; font-family: var(--cb-font-mono); font-weight: 600; background: var(--cb-mist-blue); color: var(--cb-deep-navy); border: 1px solid var(--cb-border); padding: 3px 8px; border-radius: var(--cb-radius-xs); }
    .cb-audit-row { cursor: default; }
    .cb-details-row { height: 0; }
    .cb-details-cell { padding: 0 !important; border-bottom: none !important; }
    .cb-json-details { padding: 14px 16px; background: var(--cb-deep-navy); border: 1px solid rgba(219, 229, 242, 0.22); border-radius: var(--cb-radius-sm); margin: 4px 12px 10px; overflow: auto; }
    .cb-json-details pre { margin: 0; font-size: 12px; color: var(--cb-warm-paper); font-family: var(--cb-font-mono); white-space: pre-wrap; word-break: break-all; }
    .cb-muted { color: var(--cb-ink-muted); }
    .cb-mono { font-family: var(--cb-font-mono); font-size: 13px; }
  `],
})
export class AdminAuditComponent implements OnInit {
  @ViewChild(MatTable) table?: MatTable<AdminAuditItem>;
  private readonly adminService = inject(AdminService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly actorSearch$ = new Subject<number | null>();
  private readonly actionSearch$ = new Subject<string>();

  auditLogs = signal<AdminAuditItem[]>([]);
  loading = signal(false);
  error = signal<string | null>(null);
  expandedId = signal<number | null>(null);

  actor: number | null = null;
  action = '';
  fromDate = '';
  toDate = '';
  currentPage = 0;
  totalPages = 1;
  totalElements = 0;
  readonly columns = ['createdAt', 'actorUserId', 'action', 'entityType', 'correlationId', 'expand'];

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    this.actor = params.get('actor') ? Number(params.get('actor')) : null;
    this.action = params.get('action') ?? '';
    this.fromDate = params.get('from') ?? '';
    this.toDate = params.get('to') ?? '';
    this.currentPage = Number(params.get('page') ?? '0');

    this.actorSearch$.pipe(debounceTime(300)).subscribe(() => { this.currentPage = 0; this.loadAuditLogs(); });
    this.actionSearch$.pipe(debounceTime(300)).subscribe(() => { this.currentPage = 0; this.loadAuditLogs(); });

    this.loadAuditLogs();
  }

  onActorInput(value: number | null): void { this.actor = value; this.actorSearch$.next(value); }
  onActionInput(value: string): void { this.action = value; this.actionSearch$.next(value); }

  onFilterChange(): void {
    this.currentPage = 0;
    this.loadAuditLogs();
  }

  loadAuditLogs(): void {
    this.loading.set(true);
    this.error.set(null);
    this.syncUrl();
    this.adminService.getAuditLogs({
      actor: this.actor ?? undefined,
      action: this.action || undefined,
      from: this.fromDate || undefined,
      to: this.toDate || undefined,
      page: this.currentPage,
      size: 20,
    }).subscribe({
      next: (page: AdminPage<AdminAuditItem>) => {
        this.auditLogs.set(page.content ?? page.items ?? []);
        this.totalPages = page.totalPages;
        this.totalElements = page.totalElements;
        this.loading.set(false);
      },
      error: (err: { message?: string }) => {
        this.error.set(err?.message ?? 'Failed to load audit logs');
        this.loading.set(false);
      },
    });
  }

  goToPage(page: number): void {
    this.currentPage = page;
    this.loadAuditLogs();
  }

  readonly isExpanded = (_index: number, row: AdminAuditItem): boolean => this.expandedId() === row.id;

  toggleDetails(id: number): void {
    this.expandedId.set(this.expandedId() === id ? null : id);
    this.table?.renderRows();
  }

  formatDetails(details: unknown): string {
    if (details === null || details === undefined) return 'No details';
    try { return JSON.stringify(details, null, 2); } catch { return String(details); }
  }

  private syncUrl(): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        actor: this.actor ?? null,
        action: this.action || null,
        from: this.fromDate || null,
        to: this.toDate || null,
        page: this.currentPage > 0 ? String(this.currentPage) : null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
