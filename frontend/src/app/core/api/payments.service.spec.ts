import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PaymentsService } from './payments.service';
import {
  TransferRequest,
  TransferResponse,
  VerifyRecipientResponse,
  TransactionReceiptResponse,
} from './account.models';

describe('PaymentsService (v2)', () => {
  let service: PaymentsService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [PaymentsService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(PaymentsService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  it('verifyRecipient posts accountNumber and returns verificationToken', () => {
    const mockRes: VerifyRecipientResponse = {
      registeredName: 'Bob Mehta',
      maskedAccountNumber: '****0909',
      verificationToken: 'tok-abc-123',
    };

    let result: VerifyRecipientResponse | undefined;
    service.verifyRecipient('100000000909').subscribe(res => (result = res));

    const req = httpTesting.expectOne('/api/v1/transfers/verify-recipient');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ accountNumber: '100000000909' });
    req.flush(mockRes);

    expect(result).toEqual(mockRes);
  });

  it('transfer sends POST to /api/v1/transfers with Idempotency-Key header, verificationToken, and mpin', () => {
    const payload: TransferRequest = {
      fromAccountId: 1,
      toAccountNumber: '100000000909',
      amount: 1200,
      description: 'Rent share',
      verificationToken: 'tok-abc-123',
      mpin: '482916',
    };
    const mockRes: TransferResponse = {
      transactionId: 102,
      reference: 'TRF102',
      type: 'TRANSFER',
      amount: 1200,
      fromAccountId: 1,
      toMaskedAccount: '****0909',
      balanceAfter: 13800,
      createdAt: '2026-01-01T12:05:00Z',
    };

    let result: TransferResponse | undefined;
    service.transfer(payload, 'idem-trf-789').subscribe(res => (result = res));

    const req = httpTesting.expectOne('/api/v1/transfers');
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Idempotency-Key')).toBe('idem-trf-789');
    expect(req.request.body).toEqual(payload);
    req.flush(mockRes);

    expect(result).toEqual(mockRes);
  });

  it('getReceipt fetches transaction receipt by reference', () => {
    const mockReceipt: TransactionReceiptResponse = {
      transactionId: 102,
      reference: 'TRF102',
      type: 'TRANSFER',
      status: 'POSTED',
      amount: 1200,
      timestamp: '2026-01-01T12:05:00Z',
    };

    let result: TransactionReceiptResponse | undefined;
    service.getReceipt('TRF102').subscribe(res => (result = res));

    const req = httpTesting.expectOne('/api/v1/transactions/TRF102');
    expect(req.request.method).toBe('GET');
    req.flush(mockReceipt);

    expect(result?.reference).toBe('TRF102');
  });
});
