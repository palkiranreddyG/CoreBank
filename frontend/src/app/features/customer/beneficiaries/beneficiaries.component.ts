import { Component, ChangeDetectionStrategy, inject, signal, OnInit } from '@angular/core';
import { DatePipe } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import {
  BeneficiariesService,
  Beneficiary,
  PaymentsService,
  VerifyRecipientResponse,
} from '../../../core/api';
import { ApiError, NotificationService } from '../../../core';
import { validateLuhn } from '../../../shared/utils/luhn.validator';

@Component({
  selector: 'app-customer-beneficiaries',
  standalone: true,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    MatIconModule,
    MatDialogModule,
    MatProgressSpinnerModule,
    PageHeaderComponent,
    LoadingSkeletonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
  ],
  template: `
    <div class="ben-page cb-page-enter">
      <app-page-header
        eyebrow="Recipients"
        title="Beneficiaries"
        subtitle="Manage verified recipients and send money with one click">
        <div actions>
          <button type="button" class="cb-btn cb-btn--primary" (click)="showAddForm.set(!showAddForm())">
            <mat-icon aria-hidden="true">{{ showAddForm() ? 'close' : 'person_add' }}</mat-icon>
            <span>{{ showAddForm() ? 'Cancel' : 'Add Beneficiary' }}</span>
          </button>
        </div>
      </app-page-header>

      @if (showAddForm()) {
        <section class="cb-card add-ben-card" aria-label="Add verified beneficiary">
          <h2 class="section-title">Verify &amp; Save Beneficiary</h2>
          <p class="cb-hint">Only verified active CoreBank accounts can be added (maximum 20 saved beneficiaries).</p>

          <form [formGroup]="verifyForm" (ngSubmit)="onVerify()" class="add-ben-row" novalidate>
            <div class="cb-field" style="flex:1 1 220px;">
              <label class="cb-label" for="ben-acc">12-Digit Account Number <span class="required-indicator">*</span></label>
              <input
                id="ben-acc"
                type="text"
                inputmode="numeric"
                maxlength="12"
                class="cb-input cb-mono"
                formControlName="accountNumber"
                placeholder="100000000024" />
            </div>
            <button type="submit" class="cb-btn cb-btn--secondary" [disabled]="verifying()">
              {{ verifying() ? 'Verifying…' : 'Verify Recipient' }}
            </button>
          </form>

          @if (verifyError()) {
            <div class="cb-banner cb-banner--error" role="alert" style="margin-top: 12px;">
              <mat-icon aria-hidden="true">error_outline</mat-icon>
              <span>{{ verifyError() }}</span>
            </div>
          }

          @if (verified(); as rec) {
            <div class="verified-preview">
              <div>
                <span class="cb-eyebrow">Verified Account</span>
                <p class="verified-preview__name">{{ rec.registeredName }} <span class="cb-mono">({{ rec.maskedAccountNumber }})</span></p>
              </div>
              <form [formGroup]="saveForm" (ngSubmit)="onSave()" class="save-nick-row" novalidate>
                <div class="cb-field" style="flex:1 1 200px;">
                  <label class="cb-label" for="ben-nick">Nickname <span class="required-indicator">*</span></label>
                  <input id="ben-nick" type="text" class="cb-input" formControlName="nickname" maxlength="60" placeholder="e.g. Bob Savings" />
                </div>
                <button type="submit" class="cb-btn cb-btn--primary" [disabled]="saving()">
                  {{ saving() ? 'Saving…' : 'Save Beneficiary' }}
                </button>
              </form>
            </div>
          }
        </section>
      }

      @if (loading()) {
        <app-loading-skeleton type="card" [rows]="3" />
      } @else if (error()) {
        <app-error-state title="Could not load beneficiaries" [message]="error()!" (retry)="load()" />
      } @else if (items().length === 0) {
        <app-empty-state
          icon="group"
          title="No saved beneficiaries"
          description="Verify a recipient account number to save them for quick transfers."
          actionLabel="Add Beneficiary"
          (action)="showAddForm.set(true)" />
      } @else {
        <div class="ben-grid" role="list" aria-label="Saved beneficiaries">
          @for (b of items(); track b.id) {
            <article class="cb-card cb-card--interactive ben-card" role="listitem">
              <div class="ben-card__top">
                <div>
                  <h2 class="ben-card__nick">{{ b.nickname }}</h2>
                  <p class="ben-card__name">{{ b.registeredName }}</p>
                  <span class="cb-mono cb-hint">{{ b.maskedAccountNumber }}</span>
                </div>
                <span class="cb-hint">Added {{ b.createdAt | date:'mediumDate' }}</span>
              </div>
              <div class="ben-card__actions">
                <button
                  type="button"
                  class="cb-btn cb-btn--primary cb-btn--sm"
                  [disabled]="preparingId() === b.id"
                  (click)="quickSend(b)">
                  <mat-icon aria-hidden="true">send</mat-icon>
                  <span>{{ preparingId() === b.id ? 'Preparing…' : 'Quick Send' }}</span>
                </button>
                <button
                  type="button"
                  class="cb-btn cb-btn--secondary cb-btn--sm"
                  (click)="confirmDelete(b)">
                  <mat-icon aria-hidden="true">delete_outline</mat-icon>
                  <span>Remove</span>
                </button>
              </div>
            </article>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .add-ben-card { margin-bottom: var(--cb-space-xl); }
    .section-title { font-family: var(--cb-font-display); font-size: 22px; font-weight: 500; margin-bottom: 4px; }
    .add-ben-row { display: flex; gap: 10px; align-items: flex-end; margin-top: 14px; flex-wrap: wrap; }
    .verified-preview {
      margin-top: 14px; padding: 14px; background: var(--cb-success-bg);
      border: 1px solid rgba(19, 111, 70, 0.25); border-radius: var(--cb-radius-sm);
      &__name { font-size: 16px; font-weight: 600; margin-top: 4px; }
    }
    .save-nick-row { display: flex; gap: 10px; align-items: flex-end; margin-top: 12px; flex-wrap: wrap; }
    .ben-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: var(--cb-space-md); }
    .ben-card { display: flex; flex-direction: column; justify-content: space-between; gap: 14px; }
    .ben-card__top { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
    .ben-card__nick { font-family: var(--cb-font-display); font-size: 20px; font-weight: 500; }
    .ben-card__name { font-size: 14px; color: var(--cb-ink-secondary); margin: 2px 0; }
    .ben-card__actions { display: flex; gap: 8px; padding-top: 10px; border-top: 1px solid var(--cb-border); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerBeneficiariesComponent implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly benService = inject(BeneficiariesService);
  private readonly paymentsService = inject(PaymentsService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly notification = inject(NotificationService);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly items = signal<Beneficiary[]>([]);
  readonly showAddForm = signal(false);
  readonly verifying = signal(false);
  readonly verifyError = signal<string | null>(null);
  readonly verified = signal<VerifyRecipientResponse | null>(null);
  readonly saving = signal(false);
  readonly preparingId = signal<number | null>(null);

  readonly verifyForm = this.fb.group({
    accountNumber: ['', [Validators.required, Validators.pattern(/^\d{12}$/)]],
  });

  readonly saveForm = this.fb.group({
    nickname: ['', [Validators.required, Validators.minLength(1), Validators.maxLength(60)]],
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.benService.list().subscribe({
      next: res => {
        this.items.set(res);
        this.loading.set(false);
      },
      error: (err: ApiError) => {
        this.error.set(err?.message || 'Unable to load beneficiaries.');
        this.loading.set(false);
      },
    });
  }

  onVerify(): void {
    const raw = this.verifyForm.controls.accountNumber.value.trim();
    this.verifyError.set(null);
    this.verified.set(null);
    if (!/^\d{12}$/.test(raw) || !validateLuhn(raw)) {
      this.verifyError.set('Enter a valid 12-digit CoreBank account number.');
      return;
    }
    this.verifying.set(true);
    this.paymentsService.verifyRecipient(raw).subscribe({
      next: res => {
        this.verifying.set(false);
        this.verified.set(res);
      },
      error: (err: ApiError) => {
        this.verifying.set(false);
        this.verifyError.set(
          err?.status === 429
            ? 'Too many verification attempts. Wait a moment before trying again.'
            : 'Recipient unavailable'
        );
      },
    });
  }

  onSave(): void {
    const rec = this.verified();
    if (!rec || this.saveForm.invalid || this.saving()) {
      this.saveForm.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.benService
      .add({ verificationToken: rec.verificationToken, nickname: this.saveForm.controls.nickname.value.trim() })
      .subscribe({
        next: created => {
          this.saving.set(false);
          this.items.update(list => [created, ...list]);
          this.verified.set(null);
          this.verifyForm.reset();
          this.saveForm.reset();
          this.showAddForm.set(false);
          this.notification.success(`Added ${created.nickname}.`);
        },
        error: (err: ApiError) => {
          this.saving.set(false);
          this.verifyError.set(err?.message || 'Unable to save beneficiary.');
        },
      });
  }

  quickSend(b: Beneficiary): void {
    this.preparingId.set(b.id);
    this.benService.prepareTransfer(b.id).subscribe({
      next: prep => {
        this.preparingId.set(null);
        this.router.navigate(['/app/payments'], { state: { quickSend: prep } });
      },
      error: (err: ApiError) => {
        this.preparingId.set(null);
        this.notification.error(err?.message || 'Recipient is currently unavailable.');
      },
    });
  }

  confirmDelete(b: Beneficiary): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: 'Remove Beneficiary',
        message: `Remove ${b.nickname} (${b.maskedAccountNumber}) from your saved beneficiaries?`,
        confirmLabel: 'Remove',
        destructive: true,
      },
    });
    ref.afterClosed().subscribe(confirmed => {
      if (!confirmed) return;
      this.benService.remove(b.id).subscribe({
        next: () => {
          this.items.update(list => list.filter(x => x.id !== b.id));
          this.notification.success('Beneficiary removed.');
        },
        error: (err: ApiError) => {
          this.notification.error(err?.message || 'Unable to remove beneficiary.');
        },
      });
    });
  }
}
