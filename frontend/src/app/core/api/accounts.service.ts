import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, tap, catchError, throwError } from 'rxjs';
import { Account, CreateAccountRequest, TransactionItem, TransactionQuery, TransactionPage, StatementResponse } from './account.models';

@Injectable({ providedIn: 'root' })
export class AccountsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/accounts';

  // Signals for state
  private readonly _accounts = signal<Account[]>([]);
  private readonly _loading = signal<boolean>(false);
  private readonly _error = signal<string | null>(null);

  readonly accounts = this._accounts.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  // Total balance across non-closed accounts
  readonly totalBalance = computed(() =>
    this._accounts()
      .filter(acc => acc.status !== 'CLOSED')
      .reduce((sum, acc) => sum + (Number(acc.balance) || 0), 0)
  );

  readonly activeAccounts = computed(() =>
    this._accounts().filter(acc => acc.status === 'ACTIVE')
  );

  getAccounts(): Observable<Account[]> {
    this._loading.set(true);
    this._error.set(null);
    return this.http.get<Account[]>(this.baseUrl).pipe(
      tap(accounts => {
        this._accounts.set(accounts);
        this._loading.set(false);
      }),
      catchError(err => {
        this._loading.set(false);
        const msg = err.error?.message || err.message || 'Failed to load accounts';
        this._error.set(msg);
        return throwError(() => err);
      })
    );
  }

  getAccountById(id: number): Observable<Account> {
    return this.http.get<Account>(`${this.baseUrl}/${id}`);
  }

  createAccount(request: CreateAccountRequest): Observable<Account> {
    return this.http.post<Account>(this.baseUrl, request).pipe(
      tap(newAccount => {
        this._accounts.update(accounts => [newAccount, ...accounts]);
      })
    );
  }

  getMiniStatement(accountId: number): Observable<TransactionItem[]> {
    return this.http.get<TransactionItem[]>(`${this.baseUrl}/${accountId}/mini-statement`);
  }

  getTransactions(accountId: number, query: TransactionQuery = {}): Observable<TransactionPage> {
    let params = new HttpParams();
    if (query.page !== undefined) params = params.set('page', String(query.page));
    if (query.size !== undefined) params = params.set('size', String(query.size));
    if (query.sort) params = params.set('sort', query.sort);
    if (query.from) params = params.set('from', query.from);
    if (query.to) params = params.set('to', query.to);
    if (query.type) params = params.set('type', query.type);
    return this.http.get<TransactionPage>(`${this.baseUrl}/${accountId}/transactions`, { params });
  }

  getStatement(accountId: number, from: string, to: string, page?: number, size?: number): Observable<StatementResponse> {
    let params = new HttpParams().set('from', from).set('to', to);
    if (page !== undefined) params = params.set('page', String(page));
    if (size !== undefined) params = params.set('size', String(size));
    return this.http.get<StatementResponse>(`${this.baseUrl}/${accountId}/statement`, { params });
  }

  setAccounts(accounts: Account[]): void {
    this._accounts.set(accounts);
  }
}
