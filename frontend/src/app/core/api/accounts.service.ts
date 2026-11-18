import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap, catchError, throwError } from 'rxjs';
import { Account, CreateAccountRequest, TransactionItem } from './account.models';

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

  setAccounts(accounts: Account[]): void {
    this._accounts.set(accounts);
  }
}
