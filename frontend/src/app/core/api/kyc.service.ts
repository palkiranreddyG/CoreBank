import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

export type KycDocumentType =
  | 'PAN'
  | 'AADHAAR'
  | 'PASSPORT'
  | 'VOTER_ID'
  | 'DRIVING_LICENCE'
  | 'NPR_LETTER'
  | 'NREGA_JOB_CARD';

export interface KycSubmissionPayload {
  documentType: KycDocumentType | string;
  documentNumber: string;
  file?: File | null;
  hasPan?: boolean;
  panNumber?: string;
  form60Declared?: boolean;
  ovdType?: KycDocumentType | string;
  ovdNumber?: string;
  fatherOrSpouseName?: string;
  nationality?: string;
  addressLine?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  occupation?: string;
  incomeBand?: string;
  requireDocument?: boolean;
}

export interface KycSubmissionItem {
  id: number;
  customerId: number;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  dateOfBirth?: string;
  documentType: KycDocumentType | string;
  maskedDocumentNumber: string;
  hasDocument: boolean;
  documentFileName?: string;
  documentContentType?: string;
  documentSizeBytes?: number;
  hasPan?: boolean;
  form60Declared?: boolean;
  panMasked?: string;
  ovdType?: string;
  ovdNumberMasked?: string;
  fatherOrSpouseName?: string;
  nationality?: string;
  addressLine?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  occupation?: string;
  incomeBand?: string;
  status: string;
  rejectionReason?: string;
  reviewedBy?: number;
  reviewedAt?: string;
  submittedAt: string;
  emailDelivered?: boolean | null;
  emailDeliveryError?: string | null;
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
    file?: File | null,
    details?: Omit<KycSubmissionPayload, 'documentType' | 'documentNumber' | 'file'>
  ): Observable<KycSubmissionItem> {
    if (file || details) {
      const formData = new FormData();
      if (file) {
        formData.append('file', file, file.name);
      }
      let params = new HttpParams()
        .set('documentType', documentType)
        .set('documentNumber', documentNumber);
      if (details) {
        if (details.hasPan !== undefined) params = params.set('hasPan', String(details.hasPan));
        if (details.panNumber) params = params.set('panNumber', details.panNumber);
        if (details.form60Declared !== undefined) params = params.set('form60Declared', String(details.form60Declared));
        if (details.ovdType) params = params.set('ovdType', details.ovdType);
        if (details.ovdNumber) params = params.set('ovdNumber', details.ovdNumber);
        if (details.fatherOrSpouseName) params = params.set('fatherOrSpouseName', details.fatherOrSpouseName);
        if (details.nationality) params = params.set('nationality', details.nationality);
        if (details.addressLine) params = params.set('addressLine', details.addressLine);
        if (details.city) params = params.set('city', details.city);
        if (details.state) params = params.set('state', details.state);
        if (details.postalCode) params = params.set('postalCode', details.postalCode);
        if (details.occupation) params = params.set('occupation', details.occupation);
        if (details.incomeBand) params = params.set('incomeBand', details.incomeBand);
        if (details.requireDocument !== undefined) params = params.set('requireDocument', String(details.requireDocument));
      }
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
