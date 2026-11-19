import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule, NonNullableFormBuilder, Validators } from '@angular/forms';
import { MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AdminService } from '../../../core/api/admin.service';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { AdminAccountResponse } from '../../../core/api/admin.models';

export type AccountActionType = 'FREEZE' | 'UNFREEZE' | 'CLOSE';

export interface AccountActionDialogData {
  accountId: number;
  accountNumber: string;
  customerName?: string;
  balance: number;
  action: AccountActionType;
}

export interface AccountActionDialogResult {
  success: boolean;
  updated?: AdminAccountResponse;
}

@Component({
  selector: 'app-account-action-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MoneyPipe,
  ],
  template: `
    <div class="action-dialog">
      <h2 mat-dialog-title class="dialog-title">
        <mat-icon [class]="actionIconClass()">{{ actionIcon() }}</mat-icon>
        {{ dialogTitle() }}
      </h2>

      <mat-dialog-content class="dialog-content">
        <!-- Account Info Summary -->
        <div class="account-summary-box">
          <div class="summary-row">
            <span class="summary-label">Account Number:</span>
            <code class="summary-code">{{ data.accountNumber }}</code>
          </div>
          @if (data.customerName) {
            <div class="summary-row">
              <span class="summary-label">Customer:</span>
              <span class="summary-val">{{ data.customerName }}</span>
            </div>
          }
          <div class="summary-row">
            <span class="summary-label">Current Balance:</span>
            <span class="summary-val cb-tabular font-500">{{ data.balance | money }}</span>
          </div>
        </div>

        <!-- Warning for Close Account -->
        @if (data.action === 'CLOSE') {
          <div class="warning-banner" role="alert">
            <mat-icon class="warning-icon">warning</mat-icon>
            <div>
              <strong>Closing an account is irreversible.</strong>
              <p>Once closed, the account cannot be reopened. The account balance must be exactly ₹0.00.</p>
            </div>
          </div>
        }

        <!-- Backend Error Banner (e.g. 422) -->
        @if (errorMessage()) {
          <div class="status-banner status-banner--error" role="alert" aria-live="assertive">
            <mat-icon class="status-banner__icon">error_outline</mat-icon>
            <div class="status-banner__content">
              <strong>Action Rejected</strong>
              <p>{{ errorMessage() }}</p>
            </div>
          </div>
        }

        <!-- Reason Form -->
        <form [formGroup]="form" class="reason-form" (ngSubmit)="onSubmit()">
          <div class="form-group">
            <label for="actionReason" class="form-label">
              Audit Reason <span class="required-indicator" aria-hidden="true">*</span>
            </label>
            <textarea
              id="actionReason"
              formControlName="reason"
              rows="3"
              class="form-input form-textarea"
              placeholder="Provide a required administrative justification (minimum 5 characters)…"
              [class.form-input--invalid]="form.controls.reason.touched && form.controls.reason.invalid"></textarea>

            @if (form.controls.reason.touched && form.controls.reason.invalid) {
              <span class="form-error" role="alert">
                @if (form.controls.reason.hasError('required')) {
                  Reason is required for administrative audit.
                } @else if (form.controls.reason.hasError('minlength')) {
                  Reason must be at least 5 characters.
                }
              </span>
            }
          </div>
        </form>
      </mat-dialog-content>

      <mat-dialog-actions align="end" class="dialog-actions">
        <button
          mat-stroked-button
          type="button"
          [disabled]="submitting()"
          (click)="dialogRef.close({ success: false })">
          Cancel
        </button>

        <button
          mat-flat-button
          [color]="actionButtonColor()"
          type="button"
          [disabled]="form.invalid || submitting()"
          (click)="onSubmit()"
          class="confirm-btn">
          @if (submitting()) {
            <span class="btn-content">
              <mat-icon class="spin-icon">refresh</mat-icon>
              <span>Processing…</span>
            </span>
          } @else {
            <span class="btn-content">
              <span>{{ confirmButtonText() }}</span>
            </span>
          }
        </button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .action-dialog { padding: 4px; }
    .dialog-title { display: flex; align-items: center; gap: 8px; font-size: 18px; font-weight: 600; margin: 0 0 12px 0; color: var(--cb-ink); }
    .icon-freeze { color: #c87200; }
    .icon-unfreeze { color: var(--cb-success); }
    .icon-close { color: var(--cb-error); }
    .dialog-content { display: flex; flex-direction: column; gap: 14px; min-width: 380px; max-width: 480px; padding: 0 !important; }
    .account-summary-box { background: var(--cb-surface-tint); border: 1px solid var(--cb-border); border-radius: var(--cb-radius-sm); padding: 12px; display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
    .summary-row { display: flex; justify-content: space-between; align-items: center; }
    .summary-label { color: var(--cb-ink-secondary); font-size: 12px; }
    .summary-code { font-family: monospace; font-size: 13px; background: var(--cb-canvas); padding: 2px 6px; border-radius: var(--cb-radius-xs); border: 1px solid var(--cb-border); }
    .summary-val { color: var(--cb-ink); }
    .font-500 { font-weight: 500; }
    .warning-banner { display: flex; align-items: flex-start; gap: 10px; background: #fffbeb; border: 1px solid #fef3c7; color: #92400e; padding: 10px 12px; border-radius: var(--cb-radius-sm); font-size: 12px; line-height: 1.4; }
    .warning-banner p { margin: 2px 0 0 0; }
    .warning-icon { color: #d97706; font-size: 20px; width: 20px; height: 20px; flex-shrink: 0; }
    .reason-form { margin-top: 4px; }
    .form-textarea { resize: vertical; min-height: 70px; height: auto; padding: 8px 12px; width: 100%; box-sizing: border-box; }
    .dialog-actions { padding: 16px 0 4px 0 !important; gap: 8px; }
    .confirm-btn { height: 40px; padding: 0 20px; border-radius: var(--cb-radius-pill); }
    .spin-icon { animation: spin 1s linear infinite; }
    @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
  `],
})
export class AccountActionDialogComponent {
  readonly dialogRef = inject(MatDialogRef<AccountActionDialogComponent, AccountActionDialogResult>);
  readonly data: AccountActionDialogData = inject(MAT_DIALOG_DATA);
  private readonly adminService = inject(AdminService);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly submitting = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  readonly form = this.fb.group({
    reason: this.fb.control('', [Validators.required, Validators.minLength(5)]),
  });

  dialogTitle(): string {
    switch (this.data.action) {
      case 'FREEZE':
        return 'Freeze Bank Account';
      case 'UNFREEZE':
        return 'Unfreeze Bank Account';
      case 'CLOSE':
        return 'Close Bank Account';
    }
  }

  confirmButtonText(): string {
    switch (this.data.action) {
      case 'FREEZE':
        return 'Confirm Freeze';
      case 'UNFREEZE':
        return 'Confirm Unfreeze';
      case 'CLOSE':
        return 'Confirm Close';
    }
  }

  actionIcon(): string {
    switch (this.data.action) {
      case 'FREEZE':
        return 'lock';
      case 'UNFREEZE':
        return 'lock_open';
      case 'CLOSE':
        return 'cancel';
    }
  }

  actionIconClass(): string {
    switch (this.data.action) {
      case 'FREEZE':
        return 'icon-freeze';
      case 'UNFREEZE':
        return 'icon-unfreeze';
      case 'CLOSE':
        return 'icon-close';
    }
  }

  actionButtonColor(): 'primary' | 'warn' {
    return this.data.action === 'CLOSE' ? 'warn' : 'primary';
  }

  onSubmit(): void {
    if (this.form.invalid || this.submitting()) {
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);

    const reason = this.form.controls.reason.value.trim();
    const action = this.data.action;
    const id = this.data.accountId;

    const op$ =
      action === 'FREEZE'
        ? this.adminService.freezeAccount(id, reason)
        : action === 'UNFREEZE'
        ? this.adminService.unfreezeAccount(id, reason)
        : this.adminService.closeAccount(id, reason);

    op$.subscribe({
      next: updated => {
        this.submitting.set(false);
        this.dialogRef.close({ success: true, updated });
      },
      error: err => {
        this.submitting.set(false);
        const msg = err.error?.message || err.message || 'Action could not be executed.';
        this.errorMessage.set(msg);
      },
    });
  }
}
