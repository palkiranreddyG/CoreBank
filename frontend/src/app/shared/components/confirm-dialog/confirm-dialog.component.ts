import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
} from '@angular/core';
import { MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

export interface ConfirmDialogData {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

/**
 * ConfirmDialogComponent — accessible confirmation modal with focus trap and busy guard.
 */
@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [MatDialogModule, MatButtonModule, MatProgressSpinnerModule],
  template: `
    <div class="confirm-dialog">
      <h2 mat-dialog-title class="confirm-dialog__title">{{ data.title }}</h2>

      <mat-dialog-content class="confirm-dialog__content">
        <p>{{ data.message }}</p>
      </mat-dialog-content>

      <mat-dialog-actions class="confirm-dialog__actions" align="end">
        <button
          mat-button
          class="confirm-dialog__cancel"
          [mat-dialog-close]="false"
          [disabled]="busy()"
          cdkFocusInitial>
          {{ data.cancelLabel ?? 'Cancel' }}
        </button>

        <button
          mat-flat-button
          [color]="data.destructive ? 'warn' : 'primary'"
          class="confirm-dialog__confirm"
          [disabled]="busy()"
          (click)="confirm()">
          @if (busy()) {
            <mat-spinner diameter="16" mode="indeterminate" />
          } @else {
            {{ data.confirmLabel ?? 'Confirm' }}
          }
        </button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [`
    .confirm-dialog {
      padding: var(--cb-space-lg);
      min-width: 300px;
      max-width: 440px;
      color: var(--cb-on-glass-strong);
    }

    .confirm-dialog__title {
      font-family: var(--cb-font-display);
      font-size: 22px;
      font-weight: 500;
      color: var(--cb-warm-paper);
      margin-bottom: var(--cb-space-xs);
    }

    .confirm-dialog__content p {
      font-size: 14.5px;
      line-height: 1.5;
      color: var(--cb-on-glass-strong-muted);
    }

    .confirm-dialog__actions {
      padding-top: var(--cb-space-lg) !important;
      gap: var(--cb-space-xs);
    }

    .confirm-dialog__cancel {
      color: var(--cb-warm-paper) !important;
      background: rgba(255, 255, 255, 0.10) !important;
      border: 1px solid rgba(219, 229, 242, 0.24) !important;
    }

    .confirm-dialog__confirm {
      min-width: 100px;
      background: var(--cb-warm-paper) !important;
      color: var(--cb-deep-navy) !important;
      mat-spinner { display: inline-block; margin: 0 auto; }

      &[color="warn"] {
        background: var(--cb-error) !important;
        color: var(--cb-warm-paper) !important;
      }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmDialogComponent {
  readonly data: ConfirmDialogData = inject(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<ConfirmDialogComponent>);

  readonly busy = signal(false);

  confirm(): void {
    this.busy.set(true);
    this.dialogRef.close(true);
  }
}
