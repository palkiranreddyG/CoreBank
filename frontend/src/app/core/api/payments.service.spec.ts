import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { PaymentsService } from './payments.service';
import {
  DepositRequest,
  WithdrawalRequest,
  TransferRequest,
  TransactionResponse,
  TransferResponse,
} from './account.models';

describe('PaymentsService', () => {
  let service: PaymentsService;
  let httpTesting: HttpTestingController;

  const mockTxResponse: TransactionResponse = {
    transactionId: 101,
    reference: 'TXN101',
    type: 'DEPOSIT',
    amount: 5000,
    balanceAfter: 15000,
    createdAt: '2026-01-01T12:00:00Z',
  };

  const mockTransferResponse: TransferResponse = {
    transactionId: 102,
    reference: 'TRF102',
    type: 'TRANSFER',
    amount: 1200,
    fromAccountId: 1,
    toMaskedAccount: '********0023',
    balanceAfter: 13800,
    createdAt: '2026-01-01T12:05:00Z',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        PaymentsService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(PaymentsService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  it('deposit sends POST with Idempotency-Key header and request body', () => {
    const req: DepositRequest = { amount: 5000, description: 'Test deposit' };
    const key = 'idem-dep-123';

    let result: TransactionResponse | undefined;
    service.deposit(1, req, key).subscribe((res) => {
      result = res;
    });

    const httpReq = httpTesting.expectOne('/api/v1/accounts/1/deposits');
    expect(httpReq.request.method).toBe('POST');
    expect(httpReq.request.headers.get('Idempotency-Key')).toBe(key);
    expect(httpReq.request.body).toEqual(req);
    httpReq.flush(mockTxResponse);

    expect(result).toEqual(mockTxResponse);
  });

  it('withdraw sends POST with Idempotency-Key header and request body', () => {
    const req: WithdrawalRequest = { amount: 2000, description: 'ATM withdrawal' };
    const key = 'idem-wd-456';

    let result: TransactionResponse | undefined;
    service.withdraw(1, req, key).subscribe((res) => {
      result = res;
    });

    const httpReq = httpTesting.expectOne('/api/v1/accounts/1/withdrawals');
    expect(httpReq.request.method).toBe('POST');
    expect(httpReq.request.headers.get('Idempotency-Key')).toBe(key);
    expect(httpReq.request.body).toEqual(req);
    httpReq.flush({ ...mockTxResponse, type: 'WITHDRAWAL', amount: 2000 });

    expect(result?.amount).toBe(2000);
  });

  it('transfer sends POST to /api/v1/transfers with Idempotency-Key header', () => {
    const req: TransferRequest = {
      fromAccountId: 1,
      toAccountNumber: '100000000023',
      amount: 1200,
      description: 'Rent share',
    };
    const key = 'idem-trf-789';

    let result: TransferResponse | undefined;
    service.transfer(req, key).subscribe((res) => {
      result = res;
    });

    const httpReq = httpTesting.expectOne('/api/v1/transfers');
    expect(httpReq.request.method).toBe('POST');
    expect(httpReq.request.headers.get('Idempotency-Key')).toBe(key);
    expect(httpReq.request.body).toEqual(req);
    httpReq.flush(mockTransferResponse);

    expect(result).toEqual(mockTransferResponse);
  });
});
