import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

export type KycDocumentType = 'PAN' | 'AADHAAR' | 'PASSPORT' | 'DRIVING_LICENCE';

export interface KycSubmissionItem {
  id: number;
  customerId: number;
  customerName: string;
  documentType: KycDocumentType | string;
  maskedDocumentNumber: string;
  hasDocument: boolean;
  documentFileName?: string;
  documentContentType?: string;
  status: string;
  rejectionReason?: string;
  reviewedBy?: number;
  reviewedAt?: string;
  submittedAt: string;
}

export interface KycStatusResponse {
  customerStatus: string;
  latestSubmission?: KycSubmissionItem | null;
  simulated: boolean;
}

@Injectable({ providedIn: 'root' })
export class KycService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = '/api/v1/kyc';

  getStatus(): Observable<KycStatusResponse> {
    return this.http.get<KycStatusResponse>(`${this.apiUrl}/status`);
  }

  submitKyc(
    documentType: KycDocumentType | string,
    documentNumber: string,
    file?: File | null
  ): Observable<KycSubmissionItem> {
    if (file) {
      const formData = new FormData();
      formData.append('file', file, file.name);
      const params = new HttpParams()
        .set('documentType', documentType)
        .set('documentNumber', documentNumber);
      return this.http.post<KycSubmissionItem>(`${this.apiUrl}/submissions`, formData, {
        params,
      });
    }
    return this.http.post<KycSubmissionItem>(`${this.apiUrl}/submissions`, {
      documentType,
      documentNumber,
    });
  }
}
