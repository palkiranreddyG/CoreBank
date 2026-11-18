import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap, catchError, throwError } from 'rxjs';
import { CustomerProfile, UpdateCustomerProfileRequest } from './customer.models';

@Injectable({ providedIn: 'root' })
export class CustomersService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/v1/customers';

  // Signals for state
  private readonly _profile = signal<CustomerProfile | null>(null);
  private readonly _loading = signal<boolean>(false);
  private readonly _error = signal<string | null>(null);

  readonly profile = this._profile.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  getProfile(): Observable<CustomerProfile> {
    this._loading.set(true);
    this._error.set(null);
    return this.http.get<CustomerProfile>(`${this.baseUrl}/me`).pipe(
      tap(profile => {
        this._profile.set(profile);
        this._loading.set(false);
      }),
      catchError(err => {
        this._loading.set(false);
        const msg = err.error?.message || err.message || 'Failed to load customer profile';
        this._error.set(msg);
        return throwError(() => err);
      })
    );
  }

  updateProfile(request: UpdateCustomerProfileRequest): Observable<CustomerProfile> {
    return this.http.put<CustomerProfile>(`${this.baseUrl}/me`, request).pipe(
      tap(updated => {
        this._profile.set(updated);
      })
    );
  }

  setProfile(profile: CustomerProfile | null): void {
    this._profile.set(profile);
  }
}
