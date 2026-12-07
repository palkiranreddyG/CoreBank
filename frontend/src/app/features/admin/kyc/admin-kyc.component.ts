import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  computed,
  OnInit,
  OnDestroy,
} from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl, SafeUrl } from '@angular/platform-browser';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Subscription } from 'rxjs';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { AdminService } from '../../../core/api/admin.service';
import { KycSubmissionItem } from '../../../core/api/kyc.service';
import { NotificationsApiService } from '../../../core/api/notifications-api.service';
import { AuthService, NotificationService, ApiError } from '../../../core';

const STATUS_TABS = ['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const;

@Component({
  selector: 'app-admin-kyc',
  standalone: true,
  imports: [
    CommonModule,
    DatePipe,
    ReactiveFormsModule,
    MatIconModule,
    MatDialogModule,
    MatProgressSpinnerModule,
    PageHeaderComponent,
    StatusChipComponent,
    LoadingSkeletonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
  ],
  template: `
    <app-page-header
      eyebrow="Onboarding Compliance"
      title="KYC Approval Queue"
      subtitle="Review customer identity details, PAN/Form 60 declarations, and uploaded OVD documents">
      <div actions class="kyc-header-badge">
        <span class="pending-pill cb-tabular" role="status" aria-label="Pending KYC count">
          <mat-icon aria-hidden="true">pending_actions</mat-icon>
          <span>{{ pendingCount() }} Pending</span>
        </span>
        <button type="button" class="cb-btn cb-btn--secondary cb-btn--sm" (click)="loadSubmissions()" [disabled]="loading()">
          <mat-icon aria-hidden="true">refresh</mat-icon>
          <span>Refresh</span>
        </button>
      </div>
    </app-page-header>

    <div class="kyc-admin-wrap cb-page-enter">
      @if (isReadOnlyTeller()) {
        <div class="cb-banner cb-banner--info cb-glass-subtle" role="status" style="margin-bottom: var(--cb-space-md);">
          <mat-icon aria-hidden="true">visibility</mat-icon>
          <div>
            <strong>Read-Only Teller View</strong>
            <p>You can inspect KYC submissions and preview documents. Only an Administrator can approve or reject KYC requests.</p>
          </div>
        </div>
      }

      @if (emailWarning()) {
        <div class="cb-banner cb-banner--warning" role="alert" style="margin-bottom: var(--cb-space-md);">
          <mat-icon aria-hidden="true">mail_lock</mat-icon>
          <div style="flex:1;">
            <strong>Email Delivery Warning</strong>
            <p>{{ emailWarning() }}</p>
          </div>
          <button type="button" class="cb-icon-btn" (click)="emailWarning.set(null)" aria-label="Dismiss warning">
            <mat-icon aria-hidden="true">close</mat-icon>
          </button>
        </div>
      }

      <!-- Status Filter Tabs -->
      <div class="kyc-tabs" role="tablist" aria-label="Filter KYC submissions by status">
        @for (tab of statusTabs; track tab) {
          <button
            type="button"
            role="tab"
            [attr.aria-selected]="statusFilter() === tab"
            class="kyc-tab"
            [class.kyc-tab--active]="statusFilter() === tab"
            (click)="selectTab(tab)">
            <span>{{ tab }}</span>
            @if (tab === 'PENDING' && pendingCount() > 0) {
              <span class="kyc-tab__count cb-tabular">{{ pendingCount() }}</span>
            }
          </button>
        }
      </div>

      @if (loading()) {
        <app-loading-skeleton type="card" [rows]="3" />
      } @else if (error()) {
        <app-error-state
          title="Unable to Load KYC Queue"
          [message]="error()!"
          (retry)="loadSubmissions()" />
      } @else if (submissions().length === 0) {
        <app-empty-state
          icon="verified_user"
          title="No KYC submissions in this queue"
          [description]="statusFilter() === 'PENDING'
            ? 'All pending KYC submissions have been reviewed.'
            : 'No KYC submissions match the selected status filter.'" />
      } @else {
        <div class="kyc-list cb-stagger">
          @for (sub of submissions(); track sub.id) {
            <article class="cb-card cb-card--interactive kyc-item" [attr.aria-label]="'KYC submission ' + sub.id + ' for ' + sub.customerName">
              <div class="kyc-item__head">
                <div>
                  <div class="kyc-item__name-row">
                    <h2 class="kyc-item__name">{{ sub.customerName }}</h2>
                    <app-status-chip [status]="sub.status" />
                    <span class="cb-hint cb-mono">#{{ sub.id }}</span>
                  </div>
                  <p class="kyc-item__meta">
                    @if (sub.customerEmail) { <span>{{ sub.customerEmail }}</span> · }
                    @if (sub.customerPhone) { <span class="cb-mono">{{ sub.customerPhone }}</span> · }
                    <span>Submitted {{ sub.submittedAt | date:'medium' }}</span>
                  </p>
                </div>

                <div class="kyc-item__doc-actions">
                  @if (sub.hasDocument) {
                    <button
                      type="button"
                      class="cb-btn cb-btn--secondary cb-btn--sm"
                      [disabled]="previewLoadingId() === sub.id"
                      (click)="openPreview(sub)">
                      <mat-icon aria-hidden="true">preview</mat-icon>
                      <span>{{ previewLoadingId() === sub.id ? 'Loading…' : 'Preview Document' }}</span>
                    </button>
                    <button
                      type="button"
                      class="cb-btn cb-btn--ghost cb-btn--sm"
                      (click)="downloadDocument(sub)">
                      <mat-icon aria-hidden="true">download</mat-icon>
                      <span>Download</span>
                    </button>
                  } @else {
                    <span class="cb-hint">No document file attached</span>
                  }
                </div>
              </div>

              <div class="kyc-details-grid">
                <div class="kyc-detail">
                  <span class="kyc-detail__label">OVD / Primary Doc</span>
                  <span class="kyc-detail__val">
                    {{ sub.ovdType || sub.documentType }} ·
                    <code class="cb-mono">{{ sub.ovdNumberMasked || sub.maskedDocumentNumber }}</code>
                  </span>
                </div>

                <div class="kyc-detail">
                  <span class="kyc-detail__label">Tax / PAN Status</span>
                  <span class="kyc-detail__val">
                    @if (sub.panMasked) {
                      PAN <code class="cb-mono">{{ sub.panMasked }}</code>
                    } @else if (sub.form60Declared) {
                      Form 60 Declared (No PAN)
                    } @else if (sub.documentType === 'PAN') {
                      PAN <code class="cb-mono">{{ sub.maskedDocumentNumber }}</code>
                    } @else {
                      Not specified
                    }
                  </span>
                </div>

                @if (sub.fatherOrSpouseName) {
                  <div class="kyc-detail">
                    <span class="kyc-detail__label">Father / Spouse</span>
                    <span class="kyc-detail__val">{{ sub.fatherOrSpouseName }}</span>
                  </div>
                }

                @if (sub.dateOfBirth) {
                  <div class="kyc-detail">
                    <span class="kyc-detail__label">Date of Birth</span>
                    <span class="kyc-detail__val">{{ sub.dateOfBirth }}</span>
                  </div>
                }

                @if (sub.occupation || sub.incomeBand) {
                  <div class="kyc-detail">
                    <span class="kyc-detail__label">Occupation / Income</span>
                    <span class="kyc-detail__val">{{ sub.occupation || '—' }} · {{ sub.incomeBand || '—' }}</span>
                  </div>
                }

                @if (sub.addressLine || sub.city || sub.state || sub.postalCode) {
                  <div class="kyc-detail kyc-detail--wide">
                    <span class="kyc-detail__label">Address</span>
                    <span class="kyc-detail__val">
                      {{ formatAddress(sub) }}
                    </span>
                  </div>
                }

                @if (sub.documentFileName) {
                  <div class="kyc-detail">
                    <span class="kyc-detail__label">Uploaded File</span>
                    <span class="kyc-detail__val">
                      {{ sub.documentFileName }} ({{ sub.documentContentType }})
                      @if (sub.documentSizeBytes) { · {{ (sub.documentSizeBytes / 1024).toFixed(1) }} KB }
                    </span>
                  </div>
                }
              </div>

              @if (sub.rejectionReason) {
                <div class="cb-banner cb-banner--error" style="margin-top: 12px;">
                  <mat-icon aria-hidden="true">info</mat-icon>
                  <div>
                    <strong>Rejection Reason</strong>
                    <p>{{ sub.rejectionReason }}</p>
                  </div>
                </div>
              }

              @if (sub.status === 'PENDING' && canDecide()) {
                <div class="kyc-item__decisions">
                  <button
                    type="button"
                    class="cb-btn cb-btn--primary cb-btn--sm"
                    [disabled]="actingId() === sub.id"
                    (click)="confirmApprove(sub)">
                    <mat-icon aria-hidden="true">check_circle</mat-icon>
                    <span>{{ actingId() === sub.id ? 'Processing…' : 'Approve & Open Savings' }}</span>
                  </button>
                  <button
                    type="button"
                    class="cb-btn cb-btn--danger cb-btn--sm"
                    [disabled]="actingId() === sub.id"
                    (click)="openRejectModal(sub)">
                    <mat-icon aria-hidden="true">cancel</mat-icon>
                    <span>Reject</span>
                  </button>
                </div>
              }
            </article>
          }
        </div>
      }
    </div>

    <!-- Document Preview Modal -->
    @if (previewTarget(); as target) {
      <div class="modal-backdrop" (click)="closePreview()" aria-hidden="true"></div>
      <div class="preview-modal cb-glass-strong" role="dialog" aria-modal="true" aria-label="KYC Document Preview">
        <div class="preview-modal__head">
          <div>
            <h2 class="preview-modal__title">{{ target.customerName }} — {{ target.documentFileName || 'Document' }}</h2>
            <p class="cb-hint">{{ target.ovdType || target.documentType }} · {{ target.documentContentType }}</p>
          </div>
          <div class="preview-modal__actions">
            <button type="button" class="cb-btn cb-btn--secondary cb-btn--sm" (click)="downloadDocument(target)">
              <mat-icon aria-hidden="true">download</mat-icon>
              <span>Download</span>
            </button>
            <button type="button" class="cb-icon-btn" (click)="closePreview()" aria-label="Close document preview">
              <mat-icon aria-hidden="true">close</mat-icon>
            </button>
          </div>
        </div>

        <div class="preview-modal__body">
          @if (previewType() === 'application/pdf' && previewSafeUrl()) {
            <iframe
              [src]="previewSafeUrl()!"
              class="preview-frame"
              title="Uploaded PDF Document Preview"></iframe>
          } @else if (previewImageUrl()) {
            <img
              [src]="previewImageUrl()!"
              alt="Uploaded KYC document for {{ target.customerName }}"
              class="preview-image" />
          }
        </div>
      </div>
    }

    <!-- Rejection Reason Modal -->
    @if (rejectTarget(); as target) {
      <div class="modal-backdrop" (click)="closeRejectModal()" aria-hidden="true"></div>
      <div class="reject-modal cb-glass-strong" role="dialog" aria-modal="true" aria-label="Reject KYC Submission">
        <h2 class="preview-modal__title">Reject KYC for {{ target.customerName }}</h2>
        <p class="cb-hint" style="margin: 4px 0 14px;">
          Provide a clear reason (at least 5 characters). This reason will be emailed to the customer with resubmission instructions.
        </p>

        <form [formGroup]="rejectForm" (ngSubmit)="submitReject()">
          <div class="cb-field">
            <label class="cb-label" for="kyc-reject-reason">Rejection Reason <span class="required-indicator">*</span></label>
            <textarea
              id="kyc-reject-reason"
              rows="3"
              class="cb-textarea"
              formControlName="reason"
              placeholder="e.g. Uploaded document copy is blurry; please upload a clear PNG, JPG, or PDF."></textarea>
            @if (rejectForm.controls.reason.touched && rejectForm.controls.reason.invalid) {
              <span class="cb-error-text">Reason must be at least 5 characters</span>
            }
          </div>

          <div class="reject-modal__actions">
            <button type="button" class="cb-btn cb-btn--secondary" (click)="closeRejectModal()" [disabled]="actingId() === target.id">
              Cancel
            </button>
            <button type="submit" class="cb-btn cb-btn--danger" [disabled]="actingId() === target.id">
              {{ actingId() === target.id ? 'Rejecting…' : 'Confirm Rejection' }}
            </button>
          </div>
        </form>
      </div>
    }
  `,
  styles: [`
    :host { display: block; }
    @keyframes kyc-modal-in {
      from { opacity: 0; transform: translate(-50%, -48%) scale(0.97); }
      to { opacity: 1; transform: translate(-50%, -50%) scale(1); }
    }
    .kyc-admin-wrap { padding: 0 0 var(--cb-space-xl); max-width: 1120px; margin: 0 auto; }
    .kyc-header-badge { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .pending-pill {
      display: inline-flex; align-items: center; gap: 6px; padding: 6px 14px;
      border-radius: var(--cb-radius-full);
      background: var(--cb-warning-bg);
      border: 1px solid rgba(143, 92, 18, 0.28);
      color: var(--cb-warning); font-size: 13px; font-weight: 600;
      mat-icon { font-size: 16px; width: 16px; height: 16px; }
    }
    .kyc-tabs { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: var(--cb-space-lg); }
    .kyc-tab {
      display: inline-flex; align-items: center; gap: 6px; padding: 8px 16px;
      border-radius: var(--cb-radius-full); border: 1px solid var(--cb-border);
      background: rgba(255, 255, 255, 0.62);
      -webkit-backdrop-filter: blur(12px);
      backdrop-filter: blur(12px);
      color: var(--cb-ink-secondary); font-size: 13px; font-weight: 600; cursor: pointer;
      transition: background-color var(--cb-transition), color var(--cb-transition), border-color var(--cb-transition), transform var(--cb-transition);
      &:hover { background: var(--cb-pale-lilac); color: var(--cb-ink); }
      &:active { transform: scale(0.98); }
      &--active {
        background: var(--cb-deep-navy); color: var(--cb-warm-paper); border-color: var(--cb-deep-navy);
        box-shadow: var(--cb-shadow-1);
        &:hover { background: var(--cb-navy); color: var(--cb-warm-paper); }
      }
      &__count {
        padding: 1px 7px; border-radius: var(--cb-radius-full); font-size: 11.5px; font-weight: 700;
        background: rgba(250, 247, 242, 0.22);
      }
    }
    .kyc-list { display: flex; flex-direction: column; gap: var(--cb-space-md); }
    .kyc-item {
      padding: var(--cb-space-lg);
      &__head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
      &__name-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
      &__name { font-family: var(--cb-font-display); font-size: 22px; font-weight: 500; letter-spacing: -0.015em; margin: 0; color: var(--cb-ink); }
      &__meta { font-size: 13.5px; color: var(--cb-ink-muted); margin: 4px 0 0; }
      &__doc-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      &__decisions {
        display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap;
        margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--cb-border);
      }
    }
    .kyc-details-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px 16px;
      padding: 14px 16px; background: var(--cb-pale-lilac); border-radius: var(--cb-radius-sm); border: 1px solid var(--cb-border);
    }
    .kyc-detail {
      display: flex; flex-direction: column; gap: 3px;
      &--wide { grid-column: span 2; @media (max-width: 640px) { grid-column: span 1; } }
      &__label { font-size: 11.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: var(--cb-ink-muted); }
      &__val { font-size: 13.5px; color: var(--cb-ink); }
    }
    .modal-backdrop {
      position: fixed; inset: 0; background: rgba(15, 35, 66, 0.44); z-index: 900;
      -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px);
      animation: cb-fade-in 180ms var(--cb-ease) both;
    }
    .preview-modal {
      position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
      width: min(860px, 94vw); max-height: 90vh; z-index: 910;
      display: flex; flex-direction: column; padding: var(--cb-space-lg);
      animation: kyc-modal-in 240ms var(--cb-ease) both;
      &__head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding-bottom: 12px; border-bottom: 1px solid rgba(219, 229, 242, 0.18); }
      &__title { font-family: var(--cb-font-display); font-size: 22px; font-weight: 500; letter-spacing: -0.015em; color: var(--cb-warm-paper); margin: 0; }
      &__actions { display: flex; align-items: center; gap: 8px; }
      &__body {
        flex: 1; overflow: auto; margin-top: 14px; padding: var(--cb-space-md);
        display: flex; justify-content: center; align-items: center; min-height: 300px;
        background: var(--cb-warm-paper); border-radius: var(--cb-radius-sm); border: 1px solid rgba(219, 229, 242, 0.25);
      }
    }
    .preview-image { max-width: 100%; max-height: 68vh; border-radius: var(--cb-radius-xs); border: 1px solid var(--cb-border); }
    .preview-frame { width: 100%; height: 68vh; border: 1px solid var(--cb-border); border-radius: var(--cb-radius-xs); background: var(--cb-warm-paper); }
    .reject-modal {
      position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
      width: min(480px, 92vw); z-index: 910; padding: var(--cb-space-xl);
      animation: kyc-modal-in 240ms var(--cb-ease) both;
      &__actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminKycComponent implements OnInit, OnDestroy {
  private readonly adminService = inject(AdminService);
  private readonly auth = inject(AuthService);
  private readonly notificationsApi = inject(NotificationsApiService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly fb = inject(NonNullableFormBuilder);

  private liveSub?: Subscription;

  readonly statusTabs = STATUS_TABS;
  readonly statusFilter = signal<(typeof STATUS_TABS)[number]>('PENDING');
  readonly submissions = signal<KycSubmissionItem[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly actingId = signal<number | null>(null);
  readonly emailWarning = signal<string | null>(null);

  readonly previewTarget = signal<KycSubmissionItem | null>(null);
  readonly previewLoadingId = signal<number | null>(null);
  readonly previewRawUrl = signal<string | null>(null);
  readonly previewImageUrl = signal<SafeUrl | null>(null);
  readonly previewSafeUrl = signal<SafeResourceUrl | null>(null);
  readonly previewType = signal<string>('');

  readonly rejectTarget = signal<KycSubmissionItem | null>(null);
  readonly rejectForm = this.fb.group({
    reason: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(500)]],
  });

  readonly pendingCount = this.adminService.pendingKycCount;
  readonly canDecide = computed(() => this.auth.isAdmin());
  readonly isReadOnlyTeller = computed(() => this.auth.isTeller() && !this.auth.isAdmin());

  ngOnInit(): void {
    this.loadSubmissions();
    this.adminService.getPendingKycCount().subscribe({ error: () => {} });
    this.liveSub = this.notificationsApi.liveNotification$.subscribe(n => {
      if (n.type === 'KYC_SUBMITTED') {
        this.adminService.getPendingKycCount().subscribe({ error: () => {} });
        this.loadSubmissions(false);
      }
    });
  }

  ngOnDestroy(): void {
    this.liveSub?.unsubscribe();
    this.revokePreviewUrl();
  }

  selectTab(tab: (typeof STATUS_TABS)[number]): void {
    this.statusFilter.set(tab);
    this.loadSubmissions();
  }

  loadSubmissions(showLoader = true): void {
    if (showLoader) this.loading.set(true);
    this.error.set(null);

    this.adminService.getKycSubmissions({ status: this.statusFilter(), page: 0, size: 50 }).subscribe({
      next: res => {
        this.submissions.set(res.content ?? []);
        this.loading.set(false);
      },
      error: (err: ApiError) => {
        this.error.set(err?.message || 'Failed to load KYC submissions.');
        this.loading.set(false);
      },
    });
  }

  formatAddress(sub: KycSubmissionItem): string {
    return [sub.addressLine, sub.city, sub.state, sub.postalCode].filter(Boolean).join(', ');
  }

  openPreview(sub: KycSubmissionItem): void {
    this.previewLoadingId.set(sub.id);
    this.adminService.getKycDocumentBlob(sub.id, false).subscribe({
      next: blob => {
        this.previewLoadingId.set(null);
        this.revokePreviewUrl();
        const url = URL.createObjectURL(blob);
        this.previewRawUrl.set(url);
        this.previewImageUrl.set(this.sanitizer.bypassSecurityTrustUrl(url));
        this.previewSafeUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(url));
        this.previewType.set(blob.type || sub.documentContentType || 'image/png');
        this.previewTarget.set(sub);
      },
      error: (err: ApiError) => {
        this.previewLoadingId.set(null);
        this.notification.error(err?.message || 'Unable to load KYC document preview.');
      },
    });
  }

  closePreview(): void {
    this.previewTarget.set(null);
    this.revokePreviewUrl();
  }

  downloadDocument(sub: KycSubmissionItem): void {
    this.adminService.getKycDocumentBlob(sub.id, true).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = sub.documentFileName || `kyc-${sub.id}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: (err: ApiError) => {
        this.notification.error(err?.message || 'Unable to download KYC document.');
      },
    });
  }

  confirmApprove(sub: KycSubmissionItem): void {
    if (!this.canDecide()) return;
    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      width: '440px',
      data: {
        title: 'Approve KYC & Open Savings Account',
        message: `Approve KYC for ${sub.customerName}? This will activate their profile and automatically open their Savings account.`,
        confirmLabel: 'Approve KYC',
        cancelLabel: 'Cancel',
      },
    });

    dialogRef.afterClosed().subscribe(confirmed => {
      if (!confirmed) return;
      this.actingId.set(sub.id);
      this.emailWarning.set(null);
      this.adminService.approveKyc(sub.id).subscribe({
        next: res => {
          this.actingId.set(null);
          if (res.emailDelivered === false) {
            const msg = `KYC approved & Savings account opened, but email notification failed: ${res.emailDeliveryError || 'SMTP delivery error'}`;
            this.emailWarning.set(msg);
            this.notification.info('KYC approved (email delivery failed — see warning banner).');
          } else if (res.emailDelivered === true) {
            this.notification.success(`KYC approved for ${sub.customerName}. Savings account opened and confirmation email sent.`);
          } else {
            this.notification.success(`KYC approved for ${sub.customerName} and Savings account opened.`);
          }
          this.loadSubmissions(false);
        },
        error: (err: ApiError) => {
          this.actingId.set(null);
          this.notification.error(err?.message || 'Failed to approve KYC submission.');
        },
      });
    });
  }

  openRejectModal(sub: KycSubmissionItem): void {
    if (!this.canDecide()) return;
    this.rejectForm.reset({ reason: '' });
    this.rejectTarget.set(sub);
  }

  closeRejectModal(): void {
    this.rejectTarget.set(null);
  }

  submitReject(): void {
    if (this.rejectForm.invalid || !this.rejectTarget()) {
      this.rejectForm.markAllAsTouched();
      return;
    }
    const target = this.rejectTarget()!;
    const reason = this.rejectForm.controls.reason.value.trim();
    this.actingId.set(target.id);
    this.emailWarning.set(null);

    this.adminService.rejectKyc(target.id, reason).subscribe({
      next: res => {
        this.actingId.set(null);
        this.rejectTarget.set(null);
        if (res.emailDelivered === false) {
          const msg = `KYC rejected, but rejection email failed to send: ${res.emailDeliveryError || 'SMTP delivery error'}`;
          this.emailWarning.set(msg);
          this.notification.info('KYC rejected (email delivery failed — see warning banner).');
        } else if (res.emailDelivered === true) {
          this.notification.success(`KYC rejected for ${target.customerName}. Rejection email with resubmission instructions sent.`);
        } else {
          this.notification.success(`KYC rejected for ${target.customerName}.`);
        }
        this.loadSubmissions(false);
      },
      error: (err: ApiError) => {
        this.actingId.set(null);
        this.notification.error(err?.message || 'Failed to reject KYC submission.');
      },
    });
  }

  private revokePreviewUrl(): void {
    const raw = this.previewRawUrl();
    if (raw) {
      URL.revokeObjectURL(raw);
    }
    this.previewRawUrl.set(null);
    this.previewImageUrl.set(null);
    this.previewSafeUrl.set(null);
  }
}
