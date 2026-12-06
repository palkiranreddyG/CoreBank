import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { KycSubmissionItem } from './kyc.service';
import {
  AdminStats,
  MonthlySummaryItem,
  TopAccountItem,
  AdminCustomerItem,
  AdminCustomerDetail,
  AdminAccountItem,
  AdminPage,
  AdminAccountResponse,
  AdminTransactionItem,
  InterestReportResponse,
  InterestConfigResponse,
  SetInterestConfigRequest,
  RunInterestRequest,
  InterestRunResult,
  AdminAuditItem,
  ReconciliationResponse,
  BranchOperationRequest,
  BranchTransactionResponse,
} from './admin.models';

@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/admin';

  private readonly _pendingKycCount = signal<number>(0);
  readonly pendingKycCount = this._pendingKycCount.asReadonly();

  getStats(): Observable<AdminStats> {
    return this.http.get<AdminStats>(`${this.baseUrl}/reports/stats`);
  }

  getMonthlySummary(year?: number): Observable<MonthlySummaryItem[]> {
    let params = new HttpParams();
    if (year !== undefined) {
      params = params.set('year', String(year));
    }
    return this.http.get<MonthlySummaryItem[]>(`${this.baseUrl}/reports/monthly-summary`, { params });
  }

  getTopAccounts(n = 10, from?: string, to?: string): Observable<TopAccountItem[]> {
    let params = new HttpParams().set('n', String(n));
    if (from) params = params.set('from', from);
    if (to) params = params.set('to', to);
    return this.http.get<TopAccountItem[]>(`${this.baseUrl}/reports/top-accounts`, { params });
  }

  getCustomers(query: { q?: string; status?: string; page?: number; size?: number } = {}): Observable<AdminPage<AdminCustomerItem>> {
    let params = new HttpParams();
    if (query.q) params = params.set('q', query.q);
    if (query.status && query.status !== 'ALL') params = params.set('status', query.status);
    if (query.page !== undefined) params = params.set('page', String(query.page));
    if (query.size !== undefined) params = params.set('size', String(query.size));
    return this.http.get<AdminPage<AdminCustomerItem>>(`${this.baseUrl}/customers`, { params });
  }

  getCustomerById(id: number): Observable<AdminCustomerDetail> {
    return this.http.get<AdminCustomerDetail>(`${this.baseUrl}/customers/${id}`);
  }

  getAccounts(query: { q?: string; type?: string; status?: string; page?: number; size?: number } = {}): Observable<AdminPage<AdminAccountItem>> {
    let params = new HttpParams();
    if (query.q) params = params.set('q', query.q);
    if (query.type && query.type !== 'ALL') params = params.set('type', query.type);
    if (query.status && query.status !== 'ALL') params = params.set('status', query.status);
    if (query.page !== undefined) params = params.set('page', String(query.page));
    if (query.size !== undefined) params = params.set('size', String(query.size));
    return this.http.get<AdminPage<AdminAccountItem>>(`${this.baseUrl}/accounts`, { params });
  }

  freezeAccount(id: number, reason: string): Observable<AdminAccountResponse> {
    return this.http.post<AdminAccountResponse>(`${this.baseUrl}/accounts/${id}/freeze`, { reason });
  }

  unfreezeAccount(id: number, reason: string): Observable<AdminAccountResponse> {
    return this.http.post<AdminAccountResponse>(`${this.baseUrl}/accounts/${id}/unfreeze`, { reason });
  }

  closeAccount(id: number, reason: string): Observable<AdminAccountResponse> {
    return this.http.post<AdminAccountResponse>(`${this.baseUrl}/accounts/${id}/close`, { reason });
  }

  getTransactions(query: { from?: string; to?: string; type?: string; accountNumber?: string; page?: number; size?: number } = {}): Observable<AdminPage<AdminTransactionItem>> {
    let params = new HttpParams();
    if (query.from) params = params.set('from', query.from);
    if (query.to) params = params.set('to', query.to);
    if (query.type && query.type !== 'ALL') params = params.set('type', query.type);
    if (query.accountNumber) params = params.set('accountNumber', query.accountNumber);
    if (query.page !== undefined) params = params.set('page', String(query.page));
    if (query.size !== undefined) params = params.set('size', String(query.size));
    return this.http.get<AdminPage<AdminTransactionItem>>(`${this.baseUrl}/transactions`, { params });
  }

  getInterestReport(month: string): Observable<InterestReportResponse> {
    return this.http.get<InterestReportResponse>(`${this.baseUrl}/reports/interest`, { params: new HttpParams().set('month', month) });
  }

  getInterestConfigs(): Observable<InterestConfigResponse[]> {
    return this.http.get<InterestConfigResponse[]>(`${this.baseUrl}/interest/config`);
  }

  setInterestConfig(request: SetInterestConfigRequest): Observable<InterestConfigResponse> {
    return this.http.post<InterestConfigResponse>(`${this.baseUrl}/interest/config`, request);
  }

  runInterest(request: RunInterestRequest): Observable<InterestRunResult> {
    return this.http.post<InterestRunResult>(`${this.baseUrl}/interest/run`, request);
  }

  getAuditLogs(query: { actor?: number; action?: string; from?: string; to?: string; page?: number; size?: number } = {}): Observable<AdminPage<AdminAuditItem>> {
    let params = new HttpParams();
    if (query.actor) params = params.set('actor', String(query.actor));
    if (query.action) params = params.set('action', query.action);
    if (query.from) params = params.set('from', query.from);
    if (query.to) params = params.set('to', query.to);
    if (query.page !== undefined) params = params.set('page', String(query.page));
    if (query.size !== undefined) params = params.set('size', String(query.size));
    return this.http.get<AdminPage<AdminAuditItem>>(`${this.baseUrl}/audit`, { params });
  }

  runReconciliation(): Observable<ReconciliationResponse> {
    return this.http.get<ReconciliationResponse>(`${this.baseUrl}/reconciliation`);
  }

  getKycSubmissions(query: { status?: string; page?: number; size?: number } = {}): Observable<AdminPage<KycSubmissionItem>> {
    let params = new HttpParams();
    if (query.status && query.status !== 'ALL') params = params.set('status', query.status);
    if (query.page !== undefined) params = params.set('page', String(query.page));
    if (query.size !== undefined) params = params.set('size', String(query.size));
    return this.http.get<AdminPage<KycSubmissionItem>>(`${this.baseUrl}/kyc/submissions`, { params }).pipe(
      tap(res => {
        if (query.status === 'PENDING') {
          this._pendingKycCount.set(res.totalElements ?? res.content.length);
        }
      })
    );
  }

  getPendingKycCount(): Observable<{ pendingCount: number }> {
    return this.http.get<{ pendingCount: number }>(`${this.baseUrl}/kyc/pending-count`).pipe(
      tap(res => this._pendingKycCount.set(res.pendingCount ?? 0))
    );
  }

  getKycDocumentBlob(id: number, download = false): Observable<Blob> {
    const params = new HttpParams().set('download', String(download));
    return this.http.get(`${this.baseUrl}/kyc/submissions/${id}/document`, {
      params,
      responseType: 'blob',
    });
  }

  approveKyc(id: number): Observable<KycSubmissionItem> {
    return this.http.post<KycSubmissionItem>(`${this.baseUrl}/kyc/${id}/approve`, {}).pipe(
      tap(() => this._pendingKycCount.update(c => Math.max(0, c - 1)))
    );
  }

  rejectKyc(id: number, reason: string): Observable<KycSubmissionItem> {
    return this.http.post<KycSubmissionItem>(`${this.baseUrl}/kyc/${id}/reject`, { reason }).pipe(
      tap(() => this._pendingKycCount.update(c => Math.max(0, c - 1)))
    );
  }

  branchDeposit(
    accountId: number,
    request: BranchOperationRequest,
    idempotencyKey: string
  ): Observable<BranchTransactionResponse> {
    return this.http.post<BranchTransactionResponse>(
      `${this.baseUrl}/accounts/${accountId}/branch-deposits`,
      request,
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
  }

  branchWithdrawal(
    accountId: number,
    request: BranchOperationRequest,
    idempotencyKey: string
  ): Observable<BranchTransactionResponse> {
    return this.http.post<BranchTransactionResponse>(
      `${this.baseUrl}/accounts/${accountId}/branch-withdrawals`,
      request,
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
  }
}
