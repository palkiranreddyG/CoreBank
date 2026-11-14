import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  input,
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
 * ConfirmDialogComponent — Material dialog with focus trap, busy state, Cancel/Confirm.
 *
 * Usage (from a component):
 *   const ref = this.dialog.open(ConfirmDialogComponent, {
 *     data: { title: 'Confirm', message: 'Are you sure?' }
 *   });
 *   ref.afterClosed().subscribe(confirmed => { ... });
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
      padding: var(--cb-space-xl);
      min-width: 320px;
      max-width: 440px;
    }

    .confirm-dialog__title {
      font-size: 20px;
      font-weight: 480;
      color: var(--cb-ink);
      margin-bottom: var(--cb-space-sm);
    }

    .confirm-dialog__content p {
      font-size: 15px;
      line-height: 1.5;
      color: var(--cb-ink-secondary);
    }

    .confirm-dialog__actions {
      padding-top: var(--cb-space-lg) !important;
      gap: var(--cb-space-sm);
    }

    .confirm-dialog__confirm {
      min-width: 100px;

      mat-spinner {
        display: inline-block;
        margin: 0 auto;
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
    // Immediately close with true — caller handles async work
    this.dialogRef.close(true);
  }
}

