import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  AdminStats,
  MonthlySummaryItem,
  TopAccountItem,
  AdminCustomerItem,
  AdminCustomerDetail,
  AdminAccountItem,
  AdminPage,
  AdminAccountResponse,
} from './admin.models';

@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/admin';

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
}
