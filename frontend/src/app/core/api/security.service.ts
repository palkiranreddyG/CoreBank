import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface ChangeMpinRequest {
  currentMpin: string;
  password: string;
  newMpin: string;
}

@Injectable({ providedIn: 'root' })
export class SecurityService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = '/api/v1/security';

  getMpinStatus(): Observable<{ mpinSet: boolean }> {
    return this.http.get<{ mpinSet: boolean }>(`${this.apiUrl}/mpin/status`);
  }

  setMpin(mpin: string): Observable<{ status: string; message: string }> {
    return this.http.post<{ status: string; message: string }>(`${this.apiUrl}/mpin`, { mpin });
  }

  changeMpin(req: ChangeMpinRequest): Observable<{ status: string; message: string }> {
    return this.http.put<{ status: string; message: string }>(`${this.apiUrl}/mpin`, req);
  }

  changePassword(req: ChangePasswordRequest): Observable<{ status: string; message: string }> {
    return this.http.post<{ status: string; message: string }>(
      `${this.apiUrl}/change-password`,
      req
    );
  }
}
