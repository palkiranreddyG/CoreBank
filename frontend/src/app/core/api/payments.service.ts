import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  TransactionReceiptResponse,
  TransferRequest,
  TransferResponse,
  VerifyRecipientResponse,
} from './account.models';

@Injectable({ providedIn: 'root' })
export class PaymentsService {
  private readonly http = inject(HttpClient);
  private readonly transfersUrl = '/api/v1/transfers';
  private readonly transactionsUrl = '/api/v1/transactions';

  verifyRecipient(accountNumber: string): Observable<VerifyRecipientResponse> {
    return this.http.post<VerifyRecipientResponse>(`${this.transfersUrl}/verify-recipient`, {
      accountNumber,
    });
  }

  transfer(request: TransferRequest, idempotencyKey: string): Observable<TransferResponse> {
    const headers = new HttpHeaders({ 'Idempotency-Key': idempotencyKey });
    return this.http.post<TransferResponse>(this.transfersUrl, request, { headers });
  }

  getReceipt(reference: string): Observable<TransactionReceiptResponse> {
    return this.http.get<TransactionReceiptResponse>(
      `${this.transactionsUrl}/${encodeURIComponent(reference)}`
    );
  }
}
