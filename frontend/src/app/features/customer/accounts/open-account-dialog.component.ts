import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
} from '@angular/core';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatRadioModule } from '@angular/material/radio';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AccountsService, AccountType, Account } from '../../../core/api';

@Component({
  selector: 'app-open-account-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatRadioModule,
    MatIconModule,
    MatProgressSpinnerModule,
  ],
  template: `
    <div class="open-account-dialog">
      <div class="dialog-header">
        <div class="dialog-header__icon" aria-hidden="true">
          <mat-icon>account_balance</mat-icon>
        </div>
        <div>
          <h2 mat-dialog-title class="dialog-title">Open New Bank Account</h2>
          <p class="dialog-subtitle">Select the account product suited for your banking needs</p>
        </div>
      </div>

      <mat-dialog-content class="dialog-body">
        @if (serverError()) {
          <div class="dialog-error-banner" role="alert" aria-live="assertive">
            <mat-icon class="dialog-error-icon">error_outline</mat-icon>
            <div class="dialog-error-text">
              <span class="dialog-error-title">Account Creation Failed</span>
              <p class="dialog-error-msg">{{ serverError() }}</p>
            </div>
          </div>
        }

        <form [formGroup]="form" id="openAccountForm" (ngSubmit)="onSubmit()">
          <fieldset class="type-fieldset">
            <legend class="type-legend">Select Account Type</legend>

            <mat-radio-group
              formControlName="type"
              class="type-radio-group"
              aria-label="Account Type selection">
              <label class="type-card" [class.type-card--selected]="form.controls.type.value === 'SAVINGS'">
                <div class="type-card__radio-col">
                  <mat-radio-button value="SAVINGS" id="radio-savings" />
                </div>
                <div class="type-card__content">
                  <div class="type-card__title-row">
                    <span class="type-card__name">Savings Account</span>
                    <span class="type-badge">Interest-Bearing</span>
                  </div>
                  <p class="type-card__desc">
                    Earn 3.50% p.a. interest calculated daily on closing balances and credited monthly. Ideal for personal savings and wealth accumulation.
                  </p>
                </div>
              </label>

              <label class="type-card" [class.type-card--selected]="form.controls.type.value === 'CURRENT'">
                <div class="type-card__radio-col">
                  <mat-radio-button value="CURRENT" id="radio-current" />
                </div>
                <div class="type-card__content">
                  <div class="type-card__title-row">
                    <span class="type-card__name">Current Account</span>
                    <span class="type-badge type-badge--neutral">Transactional</span>
                  </div>
                  <p class="type-card__desc">
                    Standard high-volume operational account designed for day-to-day liquidity, unrestricted transfers, and merchant settlements.
                  </p>
                </div>
              </label>
            </mat-radio-group>
          </fieldset>
        </form>
      </mat-dialog-content>

      <mat-dialog-actions align="end" class="dialog-actions">
        <button
          mat-stroked-button
          type="button"
          (click)="onCancel()"
          [disabled]="submitting()">
          Cancel
        </button>
        <button
          mat-flat-button
          color="primary"
          type="submit"
          form="openAccountForm"
          [disabled]="form.invalid || submitting()">
          @if (submitting()) {
            <mat-spinner diameter="18" aria-label="Creating account..." />
          } @else {
            <span>Open Account</span>
          }
        </button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [`
    :host {
      display: block;
    }

    .open-account-dialog {
      padding: var(--cb-space-lg);
      min-width: min(320px, 90vw);
      max-width: 520px;
      color: var(--cb-on-glass-strong);
    }

    .dialog-header {
      display: flex;
      align-items: center;
      gap: var(--cb-space-md);
      margin-bottom: var(--cb-space-md);
    }

    .dialog-header__icon {
      width: 44px;
      height: 44px;
      border-radius: var(--cb-radius-sm);
      background-color: rgba(255, 255, 255, 0.14);
      border: 1px solid rgba(255, 255, 255, 0.22);
      color: #FFFFFF;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;

      mat-icon {
        font-size: 24px;
        width: 24px;
        height: 24px;
      }
    }

    .dialog-title {
      font-family: var(--cb-font-display);
      font-size: 20px;
      font-weight: 500;
      color: #FFFFFF;
      margin: 0;
      line-height: 1.25;
    }

    .dialog-subtitle {
      font-size: 13px;
      color: var(--cb-on-glass-strong-muted);
      margin: 4px 0 0 0;
    }

    .dialog-body {
      padding: var(--cb-space-sm) 0 var(--cb-space-md) 0;
    }

    .dialog-error-banner {
      display: flex;
      align-items: flex-start;
      gap: var(--cb-space-sm);
      background-color: rgba(220, 38, 38, 0.22);
      border: 1px solid rgba(248, 113, 113, 0.45);
      border-radius: var(--cb-radius-sm);
      padding: var(--cb-space-sm) var(--cb-space-md);
      margin-bottom: var(--cb-space-md);
    }

    .dialog-error-icon {
      color: #FCA5A5;
      font-size: 20px;
      width: 20px;
      height: 20px;
      margin-top: 2px;
      flex-shrink: 0;
    }

    .dialog-error-text {
      font-size: 13px;
      line-height: 1.4;
    }

    .dialog-error-title {
      display: block;
      font-weight: 600;
      color: #FECACA;
    }

    .dialog-error-msg {
      margin: 2px 0 0 0;
      color: #FFFFFF;
    }

    .type-fieldset {
      border: none;
      padding: 0;
      margin: 0;
    }

    .type-legend {
      font-size: 13px;
      font-weight: 500;
      color: var(--cb-on-glass-strong-muted);
      margin-bottom: var(--cb-space-sm);
    }

    .type-radio-group {
      display: flex;
      flex-direction: column;
      gap: var(--cb-space-sm);
    }

    .type-card {
      display: flex;
      align-items: flex-start;
      gap: var(--cb-space-sm);
      padding: var(--cb-space-sm) var(--cb-space-md);
      border: 1px solid rgba(255, 255, 255, 0.18);
      border-radius: var(--cb-radius-md);
      background: rgba(255, 255, 255, 0.08);
      cursor: pointer;
      transition: border-color var(--cb-transition), background-color var(--cb-transition), box-shadow var(--cb-transition);

      &:hover {
        border-color: rgba(255, 255, 255, 0.36);
        background: rgba(255, 255, 255, 0.12);
      }

      &--selected {
        border-color: #93C5FD;
        background: rgba(255, 255, 255, 0.16);
        box-shadow: 0 0 0 1px #93C5FD;
      }
    }

    .type-card__radio-col {
      margin-top: 2px;
    }

    .type-card__content {
      flex: 1;
    }

    .type-card__title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--cb-space-xs);
      margin-bottom: 4px;
    }

    .type-card__name {
      font-size: 15px;
      font-weight: 500;
      color: #FFFFFF;
    }

    .type-badge {
      font-size: 11px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: var(--cb-radius-xs);
      background: rgba(147, 197, 253, 0.20);
      color: #DBEAFE;

      &--neutral {
        background: rgba(255, 255, 255, 0.14);
        color: var(--cb-on-glass-strong);
      }
    }

    .type-card__desc {
      font-size: 13px;
      color: var(--cb-on-glass-strong-muted);
      line-height: 1.45;
      margin: 0;
    }

    .dialog-actions {
      padding-top: var(--cb-space-md);
      gap: var(--cb-space-xs);

      button[mat-stroked-button] {
        color: var(--cb-warm-paper) !important;
        border-color: rgba(219, 229, 242, 0.28) !important;
        background: rgba(255, 255, 255, 0.08) !important;
      }

      button[mat-flat-button] {
        background: var(--cb-warm-paper) !important;
        color: var(--cb-deep-navy) !important;
      }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenAccountDialogComponent {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly accountsService = inject(AccountsService);
  readonly dialogRef = inject(MatDialogRef<OpenAccountDialogComponent, Account | null>);

  readonly submitting = signal<boolean>(false);
  readonly serverError = signal<string | null>(null);

  readonly form = this.fb.group({
    type: this.fb.control<AccountType>('SAVINGS', [Validators.required]),
  });

  onSubmit(): void {
    if (this.form.invalid || this.submitting()) {
      return;
    }

    this.submitting.set(true);
    this.serverError.set(null);

    const selectedType = this.form.controls.type.value;
    this.accountsService.createAccount({ type: selectedType }).subscribe({
      next: (account) => {
        this.submitting.set(false);
        this.dialogRef.close(account);
      },
      error: (err) => {
        this.submitting.set(false);
        const errorMsg =
          err.error?.message ||
          err.message ||
          'Failed to open account. Please check your eligibility and try again.';
        this.serverError.set(errorMsg);
      },
    });
  }

  onCancel(): void {
    this.dialogRef.close(null);
  }
}
