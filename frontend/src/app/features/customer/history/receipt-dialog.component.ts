import { Component, ChangeDetectionStrategy, inject, signal, OnInit } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { PaymentsService, TransactionReceiptResponse } from '../../../core/api';
import { ApiError, NotificationService } from '../../../core';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

@Component({
  selector: 'app-receipt-dialog',
  standalone: true,
  imports: [DatePipe, MatDialogModule, MatIconModule, MatProgressSpinnerModule, MoneyPipe],
  template: `
    <div class="receipt-dialog">
      <div class="receipt-dialog__head">
        <div>
          <p class="cb-eyebrow">Verified Ledger Receipt</p>
          <h2 mat-dialog-title class="receipt-dialog__title">Transaction Receipt</h2>
        </div>
        <button type="button" class="cb-icon-btn no-print" (click)="dialogRef.close()" aria-label="Close receipt">
          <mat-icon aria-hidden="true">close</mat-icon>
        </button>
      </div>

      <mat-dialog-content>
        @if (loading()) {
          <div style="display:flex;align-items:center;gap:10px;padding:24px 0;">
            <mat-spinner diameter="22" />
            <span>Loading receipt…</span>
          </div>
        } @else if (error()) {
          <div class="cb-banner cb-banner--error" role="alert">
            <mat-icon aria-hidden="true">error_outline</mat-icon>
            <span>{{ error() }}</span>
          </div>
        } @else if (receipt(); as r) {
          <div class="receipt-amount-hero">
            <span class="cb-eyebrow">{{ r.type }} · {{ r.status }}</span>
            <p class="cb-display cb-tabular receipt-amount-hero__num">{{ r.amount | money }}</p>
          </div>

          <div class="receipt-grid">
            <div class="receipt-row">
              <span class="receipt-label">Reference</span>
              <span class="receipt-value"><code>{{ r.reference }}</code></span>
            </div>
            @if (r.fromParty) {
              <div class="receipt-row">
                <span class="receipt-label">From</span>
                <span class="receipt-value">{{ r.fromParty.name }} ({{ r.fromParty.maskedAccountNumber }})</span>
              </div>
            }
            @if (r.toParty) {
              <div class="receipt-row">
                <span class="receipt-label">To</span>
                <span class="receipt-value">{{ r.toParty.name }} ({{ r.toParty.maskedAccountNumber }})</span>
              </div>
            }
            @if (r.description) {
              <div class="receipt-row">
                <span class="receipt-label">Memo</span>
                <span class="receipt-value">{{ r.description }}</span>
              </div>
            }
            @if (r.paymentMethod) {
              <div class="receipt-row">
                <span class="receipt-label">Channel / Method</span>
                <span class="receipt-value">{{ r.paymentMethod }} {{ r.receiptReference ? '(' + r.receiptReference + ')' : '' }}</span>
              </div>
            }
            <div class="receipt-row">
              <span class="receipt-label">Timestamp</span>
              <span class="receipt-value cb-tabular">{{ r.timestamp | date:'medium' }}</span>
            </div>
          </div>
        }
      </mat-dialog-content>

      @if (receipt(); as r) {
        <mat-dialog-actions align="end" class="receipt-dialog__actions no-print">
          <button type="button" class="cb-btn cb-btn--secondary cb-btn--sm" (click)="copyRef(r.reference)">
            <mat-icon aria-hidden="true">content_copy</mat-icon>
            <span>Copy Reference</span>
          </button>
          <button type="button" class="cb-btn cb-btn--primary cb-btn--sm" (click)="print()">
            <mat-icon aria-hidden="true">print</mat-icon>
            <span>Print / PDF</span>
          </button>
        </mat-dialog-actions>
      }
    </div>
  `,
  styles: [`
    .receipt-dialog { padding: var(--cb-space-lg); min-width: min(460px, 90vw); color: var(--cb-on-glass-strong); }
    .receipt-dialog__head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px; }
    .receipt-dialog__title { font-family: var(--cb-font-display); font-size: 22px; font-weight: 500; margin: 4px 0 0; padding: 0; color: var(--cb-warm-paper); }
    .receipt-amount-hero { text-align: center; padding: 16px; background: rgba(255, 255, 255, 0.08); border: 1px solid rgba(219, 229, 242, 0.18); border-radius: var(--cb-radius-sm); margin-bottom: 12px; }
    .receipt-amount-hero__num { font-size: 32px; font-weight: 500; margin-top: 4px; color: var(--cb-warm-paper); }
    .receipt-dialog__actions { gap: 8px; padding-top: 16px; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReceiptDialogComponent implements OnInit {
  private readonly data: { reference: string } = inject(MAT_DIALOG_DATA);
  readonly dialogRef = inject(MatDialogRef<ReceiptDialogComponent>);
  private readonly paymentsService = inject(PaymentsService);
  private readonly notification = inject(NotificationService);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly receipt = signal<TransactionReceiptResponse | null>(null);

  ngOnInit(): void {
    this.paymentsService.getReceipt(this.data.reference).subscribe({
      next: res => {
        this.receipt.set(res);
        this.loading.set(false);
      },
      error: (err: ApiError) => {
        this.error.set(err?.message || 'Unable to load receipt.');
        this.loading.set(false);
      },
    });
  }

  copyRef(ref: string): void {
    navigator.clipboard?.writeText(ref).then(() => {
      this.notification.success('Reference copied to clipboard.');
    });
  }

  print(): void {
    window.print();
  }
}
