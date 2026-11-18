import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AccountsService } from './accounts.service';
import { Account, CreateAccountRequest, TransactionItem } from './account.models';

describe('AccountsService', () => {
  let service: AccountsService;
  let httpTesting: HttpTestingController;

  const mockAccounts: Account[] = [
    {
      id: 1,
      accountNumber: '100000000001',
      type: 'SAVINGS',
      status: 'ACTIVE',
      currency: 'INR',
      balance: 15000.5,
      createdAt: '2026-01-01T10:00:00Z',
      lastTransactionAt: '2026-01-05T12:00:00Z',
    },
    {
      id: 2,
      accountNumber: '100000000002',
      type: 'CURRENT',
      status: 'FROZEN',
      currency: 'INR',
      balance: 5000.0,
      createdAt: '2026-01-02T10:00:00Z',
      lastTransactionAt: null,
    },
    {
      id: 3,
      accountNumber: '100000000003',
      type: 'SAVINGS',
      status: 'CLOSED',
      currency: 'INR',
      balance: 9999.0,
      createdAt: '2026-01-03T10:00:00Z',
      lastTransactionAt: null,
    },
  ];

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        AccountsService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(AccountsService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  it('starts with empty accounts and false loading', () => {
    expect(service.accounts()).toEqual([]);
    expect(service.loading()).toBe(false);
    expect(service.error()).toBeNull();
    expect(service.totalBalance()).toBe(0);
  });

  it('getAccounts fetches accounts and updates signals', () => {
    let result: Account[] = [];
    service.getAccounts().subscribe(data => {
      result = data;
    });

    expect(service.loading()).toBe(true);

    const req = httpTesting.expectOne('/api/v1/accounts');
    expect(req.request.method).toBe('GET');
    req.flush(mockAccounts);

    expect(result).toEqual(mockAccounts);
    expect(service.accounts()).toEqual(mockAccounts);
    expect(service.loading()).toBe(false);
    expect(service.error()).toBeNull();
  });

  it('totalBalance excludes CLOSED accounts from calculation', () => {
    service.setAccounts(mockAccounts);
    // Active: 15000.50, Frozen: 5000.00, Closed: 9999.00 (excluded)
    // Total should be 20000.50
    expect(service.totalBalance()).toBe(20000.5);
  });

  it('getAccountById fetches single account by id', () => {
    let result: Account | undefined;
    service.getAccountById(1).subscribe(data => {
      result = data;
    });

    const req = httpTesting.expectOne('/api/v1/accounts/1');
    expect(req.request.method).toBe('GET');
    req.flush(mockAccounts[0]);

    expect(result).toEqual(mockAccounts[0]);
  });

  it('createAccount sends POST and updates accounts signal', () => {
    const createReq: CreateAccountRequest = { type: 'SAVINGS' };
    const newAcc: Account = {
      id: 4,
      accountNumber: '100000000004',
      type: 'SAVINGS',
      status: 'ACTIVE',
      currency: 'INR',
      balance: 0,
      createdAt: '2026-02-01T10:00:00Z',
      lastTransactionAt: null,
    };

    service.setAccounts(mockAccounts);

    let created: Account | undefined;
    service.createAccount(createReq).subscribe(data => {
      created = data;
    });

    const req = httpTesting.expectOne('/api/v1/accounts');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(createReq);
    req.flush(newAcc);

    expect(created).toEqual(newAcc);
    expect(service.accounts()[0]).toEqual(newAcc);
    expect(service.accounts().length).toBe(4);
  });

  it('getMiniStatement retrieves recent transactions for an account', () => {
    const miniStatement: TransactionItem[] = [
      {
        transactionId: 101,
        reference: 'TXN101',
        type: 'DEPOSIT',
        direction: 'CR',
        amount: 2500,
        balanceAfter: 15000.5,
        description: 'Test Deposit',
        postedAt: '2026-01-05T12:00:00Z',
      },
    ];

    let items: TransactionItem[] = [];
    service.getMiniStatement(1).subscribe(data => {
      items = data;
    });

    const req = httpTesting.expectOne('/api/v1/accounts/1/mini-statement');
    expect(req.request.method).toBe('GET');
    req.flush(miniStatement);

    expect(items).toEqual(miniStatement);
  });

  it('sets error signal when getAccounts fails', () => {
    service.getAccounts().subscribe({
      next: () => {},
      error: () => {},
    });

    const req = httpTesting.expectOne('/api/v1/accounts');
    req.flush({ message: 'Network error' }, { status: 500, statusText: 'Server Error' });

    expect(service.loading()).toBe(false);
    expect(service.error()).toBe('Network error');
  });
});
