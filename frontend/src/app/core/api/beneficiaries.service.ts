import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface Beneficiary {
  id: number;
  maskedAccountNumber: string;
  registeredName: string;
  nickname: string;
  createdAt: string;
}

export interface CreateBeneficiaryRequest {
  verificationToken: string;
  nickname: string;
}

export interface PrepareBeneficiaryTransferResponse {
  beneficiaryId: number;
  accountNumber: string;
  maskedAccountNumber: string;
  registeredName: string;
  nickname: string;
  verificationToken: string;
}

@Injectable({ providedIn: 'root' })
export class BeneficiariesService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = '/api/v1/beneficiaries';

  list(): Observable<Beneficiary[]> {
    return this.http.get<Beneficiary[]>(this.apiUrl);
  }

  add(req: CreateBeneficiaryRequest): Observable<Beneficiary> {
    return this.http.post<Beneficiary>(this.apiUrl, req);
  }

  prepareTransfer(id: number): Observable<PrepareBeneficiaryTransferResponse> {
    return this.http.post<PrepareBeneficiaryTransferResponse>(
      `${this.apiUrl}/${id}/prepare-transfer`,
      {}
    );
  }

  remove(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}
