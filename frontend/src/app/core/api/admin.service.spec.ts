import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { AdminService } from './admin.service';
import {
  AdminStats, MonthlySummaryItem, TopAccountItem,
  AdminPage, AdminCustomerItem, AdminAccountItem, AdminCustomerDetail, AdminAccountResponse,
  AdminTransactionItem, InterestConfigResponse, InterestRunResult, AdminAuditItem, ReconciliationResponse,
} from './admin.models';

describe('AdminService', () => {
  let service: AdminService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        AdminService,
      ],
    });
    service = TestBed.inject(AdminService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  it('fetches admin stats from /api/v1/admin/reports/stats', () => {
    const mockStats: AdminStats = {
      totalCustomers: 120,
      activeAccounts: 200,
      frozenAccounts: 5,
      closedAccounts: 10,
      totalCustomerBalance: 5000000,
      transactionsToday: 45,
      transactionsThisMonth: 1250,
      depositsToday: 150000,
      withdrawalsToday: 80000,
    };

    service.getStats().subscribe(stats => {
      expect(stats).toEqual(mockStats);
      expect(stats.totalCustomers).toBe(120);
    });

    const req = httpMock.expectOne('/api/v1/admin/reports/stats');
    expect(req.request.method).toBe('GET');
    req.flush(mockStats);
  });

  it('fetches monthly summary with optional year parameter', () => {
    const mockSummary: MonthlySummaryItem[] = [
      {
        month: 1,
        depositCount: 100,
        depositTotal: 500000,
        withdrawalCount: 80,
        withdrawalTotal: 300000,
        transferCount: 50,
        transferTotal: 200000,
      },
    ];

    service.getMonthlySummary(2026).subscribe(res => {
      expect(res.length).toBe(1);
      expect(res[0].depositTotal).toBe(500000);
    });

    const req = httpMock.expectOne(r => r.url === '/api/v1/admin/reports/monthly-summary' && r.params.get('year') === '2026');
    expect(req.request.method).toBe('GET');
    req.flush(mockSummary);
  });

  it('fetches top accounts from /api/v1/admin/reports/top-accounts', () => {
    const mockTop: TopAccountItem[] = [
      { rank: 1, accountId: 10, accountNumber: '********1234', customerName: 'Test Corp', volume: 2000000, entryCount: 50 },
    ];

    service.getTopAccounts(5).subscribe(res => {
      expect(res.length).toBe(1);
      expect(res[0].rank).toBe(1);
    });

    const req = httpMock.expectOne(r => r.url === '/api/v1/admin/reports/top-accounts' && r.params.get('n') === '5');
    expect(req.request.method).toBe('GET');
    req.flush(mockTop);
  });

  it('searches customers with query, status, and pagination', () => {
    const mockPage: AdminPage<AdminCustomerItem> = {
      content: [{ id: 1, fullName: 'Alice Demo', email: 'a***@example.com', phone: '******1234', status: 'ACTIVE', createdAt: '2026-01-01T00:00:00Z', accountCount: 2 }],
      page: 0,
      size: 10,
      totalElements: 1,
      totalPages: 1,
    };

    service.getCustomers({ q: 'Alice', status: 'ACTIVE', page: 0, size: 10 }).subscribe(res => {
      expect(res.content.length).toBe(1);
      expect(res.content[0].fullName).toBe('Alice Demo');
    });

    const req = httpMock.expectOne(r =>
      r.url === '/api/v1/admin/customers' &&
      r.params.get('q') === 'Alice' &&
      r.params.get('status') === 'ACTIVE' &&
      r.params.get('page') === '0' &&
      r.params.get('size') === '10'
    );
    expect(req.request.method).toBe('GET');
    req.flush(mockPage);
  });

  it('fetches customer details by id from /api/v1/admin/customers/:id', () => {
    const mockDetail: AdminCustomerDetail = {
      id: 1,
      fullName: 'Alice Demo',
      email: 'a***@example.com',
      phone: '******1234',
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00Z',
      accounts: [
        { id: 101, accountNumber: '100000000016', kind: 'CUSTOMER', type: 'SAVINGS', status: 'ACTIVE', currency: 'INR', balance: 50000, createdAt: '2026-01-01T00:00:00Z' },
      ],
    };

    service.getCustomerById(1).subscribe(res => {
      expect(res.fullName).toBe('Alice Demo');
      expect(res.accounts.length).toBe(1);
    });

    const req = httpMock.expectOne('/api/v1/admin/customers/1');
    expect(req.request.method).toBe('GET');
    req.flush(mockDetail);
  });

  it('searches accounts with query, type, status, and pagination', () => {
    const mockPage: AdminPage<AdminAccountItem> = {
      content: [
        { id: 1, accountNumber: '100000000016', customerName: 'Alice Demo', kind: 'CUSTOMER', type: 'SAVINGS', status: 'ACTIVE', balance: 50000, createdAt: '2026-01-01T00:00:00Z' },
      ],
      page: 0,
      size: 20,
      totalElements: 1,
      totalPages: 1,
    };

    service.getAccounts({ q: '1000', type: 'SAVINGS', status: 'ACTIVE', page: 0, size: 20 }).subscribe(res => {
      expect(res.content.length).toBe(1);
      expect(res.content[0].accountNumber).toBe('100000000016');
    });

    const req = httpMock.expectOne(r =>
      r.url === '/api/v1/admin/accounts' &&
      r.params.get('q') === '1000' &&
      r.params.get('type') === 'SAVINGS' &&
      r.params.get('status') === 'ACTIVE'
    );
    expect(req.request.method).toBe('GET');
    req.flush(mockPage);
  });

  it('posts freeze account request with reason', () => {
    const mockRes: AdminAccountResponse = {
      id: 1,
      accountNumber: '100000000016',
      type: 'SAVINGS',
      status: 'FROZEN',
      currency: 'INR',
      balance: 50000,
      createdAt: '2026-01-01T00:00:00Z',
    };

    service.freezeAccount(1, 'Suspicious transaction velocity').subscribe(res => {
      expect(res.status).toBe('FROZEN');
    });

    const req = httpMock.expectOne('/api/v1/admin/accounts/1/freeze');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ reason: 'Suspicious transaction velocity' });
    req.flush(mockRes);
  });

  it('posts unfreeze account request with reason', () => {
    const mockRes: AdminAccountResponse = {
      id: 1,
      accountNumber: '100000000016',
      type: 'SAVINGS',
      status: 'ACTIVE',
      currency: 'INR',
      balance: 50000,
      createdAt: '2026-01-01T00:00:00Z',
    };

    service.unfreezeAccount(1, 'Identity verified in branch').subscribe(res => {
      expect(res.status).toBe('ACTIVE');
    });

    const req = httpMock.expectOne('/api/v1/admin/accounts/1/unfreeze');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ reason: 'Identity verified in branch' });
    req.flush(mockRes);
  });

  it('posts close account request with reason', () => {
    const mockRes: AdminAccountResponse = {
      id: 1,
      accountNumber: '100000000016',
      type: 'SAVINGS',
      status: 'CLOSED',
      currency: 'INR',
      balance: 0,
      createdAt: '2026-01-01T00:00:00Z',
    };

    service.closeAccount(1, 'Customer requested account closure').subscribe(res => {
      expect(res.status).toBe('CLOSED');
    });

    const req = httpMock.expectOne('/api/v1/admin/accounts/1/close');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ reason: 'Customer requested account closure' });
    req.flush(mockRes);
  });

  it('fetches transactions with filters from /api/v1/admin/transactions', () => {
    const mockPage: AdminPage<AdminTransactionItem> = {
      content: [{ id: 1, reference: 'TXN001', type: 'DEPOSIT', amount: 5000, createdAt: '2026-11-01T10:00:00Z' }],
      page: 0, size: 20, totalElements: 1, totalPages: 1,
    };
    service.getTransactions({ type: 'DEPOSIT', page: 0, size: 20 }).subscribe(res => {
      expect(res.content.length).toBe(1);
      expect(res.content[0].type).toBe('DEPOSIT');
    });
    const req = httpMock.expectOne(r => r.url === '/api/v1/admin/transactions' && r.params.get('type') === 'DEPOSIT');
    expect(req.request.method).toBe('GET');
    req.flush(mockPage);
  });

  it('fetches interest configs from /api/v1/admin/interest/config', () => {
    const mockConfigs: InterestConfigResponse[] = [{ id: 1, annualRate: 4.5, effectiveFrom: '2026-01-01' }];
    service.getInterestConfigs().subscribe(res => { expect(res[0].annualRate).toBe(4.5); });
    const req = httpMock.expectOne('/api/v1/admin/interest/config');
    expect(req.request.method).toBe('GET');
    req.flush(mockConfigs);
  });

  it('posts run interest to /api/v1/admin/interest/run', () => {
    const mockResult: InterestRunResult = { processed: 10, credited: 8, skipped: 1, failed: 1, totalInterest: 2500 };
    service.runInterest({ month: '2026-10' }).subscribe(res => { expect(res.credited).toBe(8); });
    const req = httpMock.expectOne('/api/v1/admin/interest/run');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ month: '2026-10' });
    req.flush(mockResult);
  });

  it('fetches audit logs with filters from /api/v1/admin/audit', () => {
    const mockPage: AdminPage<AdminAuditItem> = {
      content: [{ id: 1, actorUserId: 1, action: 'FREEZE_ACCOUNT', createdAt: '2026-11-01T10:00:00Z' }],
      page: 0, size: 20, totalElements: 1, totalPages: 1,
    };
    service.getAuditLogs({ action: 'FREEZE_ACCOUNT', page: 0, size: 20 }).subscribe(res => {
      expect(res.content[0].action).toBe('FREEZE_ACCOUNT');
    });
    const req = httpMock.expectOne(r => r.url === '/api/v1/admin/audit' && r.params.get('action') === 'FREEZE_ACCOUNT');
    expect(req.request.method).toBe('GET');
    req.flush(mockPage);
  });

  it('runs reconciliation via GET /api/v1/admin/reconciliation', () => {
    const mockRecon: ReconciliationResponse = { status: 'OK', accountsChecked: 100, transactionsChecked: 500, mismatches: [] };
    service.runReconciliation().subscribe(res => { expect(res.status).toBe('OK'); });
    const req = httpMock.expectOne('/api/v1/admin/reconciliation');
    expect(req.request.method).toBe('GET');
    req.flush(mockRecon);
  });
});
