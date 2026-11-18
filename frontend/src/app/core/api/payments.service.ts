import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  DepositRequest,
  WithdrawalRequest,
  TransferRequest,
  TransactionResponse,
  TransferResponse,
} from './account.models';

@Injectable({ providedIn: 'root' })
export class PaymentsService {
  private readonly http = inject(HttpClient);
  private readonly accountsUrl = '/api/v1/accounts';
  private readonly transfersUrl = '/api/v1/transfers';

  deposit(
    accountId: number,
    request: DepositRequest,
    idempotencyKey: string
  ): Observable<TransactionResponse> {
    const headers = new HttpHeaders({ 'Idempotency-Key': idempotencyKey });
    return this.http.post<TransactionResponse>(
      `${this.accountsUrl}/${accountId}/deposits`,
      request,
      { headers }
    );
  }

  withdraw(
    accountId: number,
    request: WithdrawalRequest,
    idempotencyKey: string
  ): Observable<TransactionResponse> {
    const headers = new HttpHeaders({ 'Idempotency-Key': idempotencyKey });
    return this.http.post<TransactionResponse>(
      `${this.accountsUrl}/${accountId}/withdrawals`,
      request,
      { headers }
    );
  }

  transfer(
    request: TransferRequest,
    idempotencyKey: string
  ): Observable<TransferResponse> {
    const headers = new HttpHeaders({ 'Idempotency-Key': idempotencyKey });
    return this.http.post<TransferResponse>(this.transfersUrl, request, {
      headers,
    });
  }
}
