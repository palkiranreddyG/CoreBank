import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import {
  AuthResponse,
  LoginRequest,
  RegisterRequest,
  RegisterResponse,
  ResendOtpRequest,
  ResendOtpResponse,
  UserSummary,
  VerifyEmailRequest,
} from '../models/auth.models';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly API = '/api/v1/auth';

  // ── In-memory token: NEVER persisted to localStorage/sessionStorage ──
  private readonly _accessToken = signal<string | null>(null);
  private readonly _currentUser = signal<UserSummary | null>(null);

  readonly accessToken = this._accessToken.asReadonly();
  readonly currentUser = this._currentUser.asReadonly();
  readonly isAuthenticated = computed(() => !!this._accessToken());
  readonly isAdmin = computed(
    () => this._currentUser()?.roles?.includes('ADMIN') ?? false
  );
  readonly isTeller = computed(
    () => this._currentUser()?.roles?.includes('TELLER') ?? false
  );
  readonly isCustomer = computed(
    () => this._currentUser()?.roles?.includes('CUSTOMER') ?? false
  );

  login(req: LoginRequest): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.API}/login`, req, { withCredentials: true })
      .pipe(
        tap(res => {
          this._accessToken.set(res.accessToken);
          this._currentUser.set(res.user);
        })
      );
  }

  register(req: RegisterRequest): Observable<RegisterResponse> {
    return this.http.post<RegisterResponse>(`${this.API}/register`, req, {
      withCredentials: true,
    });
  }

  verifyEmail(req: VerifyEmailRequest): Observable<{ status: string; message: string }> {
    return this.http.post<{ status: string; message: string }>(
      `${this.API}/verify-email`,
      req,
      { withCredentials: true }
    );
  }

  resendOtp(req: ResendOtpRequest): Observable<ResendOtpResponse> {
    return this.http.post<ResendOtpResponse>(`${this.API}/resend-otp`, req, {
      withCredentials: true,
    });
  }

  refresh(): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.API}/refresh`, {}, { withCredentials: true })
      .pipe(
        tap(res => {
          this._accessToken.set(res.accessToken);
          this._currentUser.set(res.user);
        })
      );
  }

  logout(): Observable<{ message: string }> {
    return this.http
      .post<{ message: string }>(`${this.API}/logout`, {}, { withCredentials: true })
      .pipe(
        tap(() => {
          this.clearSession();
        })
      );
  }

  /** Clear in-memory session (called by interceptor on refresh failure) */
  clearSession(): void {
    this._accessToken.set(null);
    this._currentUser.set(null);
  }
}
