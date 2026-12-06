import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap, catchError, throwError } from 'rxjs';
import {
  CustomerProfile,
  ProfileCompletionRequest,
  UpdateCustomerProfileRequest,
} from './customer.models';

@Injectable({ providedIn: 'root' })
export class CustomersService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = '/api/v1/customers';

  private readonly _profile = signal<CustomerProfile | null>(null);
  private readonly _loading = signal<boolean>(false);
  private readonly _error = signal<string | null>(null);

  readonly profile = this._profile.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  getProfile(): Observable<CustomerProfile> {
    this._loading.set(true);
    this._error.set(null);
    return this.http.get<CustomerProfile>(`${this.apiUrl}/me`).pipe(
      tap(p => {
        this._profile.set(p);
        this._loading.set(false);
      }),
      catchError(err => {
        const msg = err?.error?.message || err?.message || 'Unable to load profile';
        this._error.set(msg);
        this._loading.set(false);
        return throwError(() => err);
      })
    );
  }

  updateProfile(request: UpdateCustomerProfileRequest): Observable<CustomerProfile> {
    return this.http.put<CustomerProfile>(`${this.apiUrl}/me`, request).pipe(
      tap(p => this._profile.set(p))
    );
  }

  completeProfile(request: ProfileCompletionRequest): Observable<CustomerProfile> {
    return this.http.put<CustomerProfile>(`${this.apiUrl}/me/profile-completion`, request).pipe(
      tap(p => this._profile.set(p))
    );
  }

  acknowledgeOnboarding(): Observable<CustomerProfile> {
    return this.http.post<CustomerProfile>(`${this.apiUrl}/me/onboarding/acknowledge`, {}).pipe(
      tap(p => this._profile.set(p))
    );
  }
}
