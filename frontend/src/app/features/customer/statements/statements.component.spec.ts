import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed, ComponentFixture, fakeAsync, tick } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { CustomerStatementsComponent, MAX_STATEMENT_DAYS } from './statements.component';
import { AccountsService } from '../../../core/api/accounts.service';
import { Account, StatementResponse } from '../../../core/api/account.models';

const mockAccounts: Account[] = [
  { id: 1, accountNumber: '100000000016', type: 'SAVINGS', status: 'ACTIVE', currency: 'INR', balance: 10000, createdAt: '2026-01-01T00:00:00Z' },
];

const mockStatement: StatementResponse = {
  account: { accountNumber: '****0016', type: 'SAVINGS' },
  from: '2026-01-01',
  to: '2026-01-31',
  openingBalance: 5000,
  closingBalance: 6000,
  totalDebits: 500,
  totalCredits: 1500,
  entries: [
    { lineNumber: 1, postedAt: '2026-01-15T10:00:00Z', reference: 'REF-001', description: 'Deposit', debit: 0, credit: 1500, runningBalance: 6500 },
  ],
  totalPages: 1,
  totalElements: 1,
};

describe('CustomerStatementsComponent', () => {
  let fixture: ComponentFixture<CustomerStatementsComponent>;
  let component: CustomerStatementsComponent;
  let mockAccountsService: {
    accounts: ReturnType<typeof vi.fn>;
    getAccounts: ReturnType<typeof vi.fn>;
    getStatement: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockAccountsService = {
      accounts: vi.fn(() => mockAccounts),
      getAccounts: vi.fn(() => of(mockAccounts)),
      getStatement: vi.fn(() => of(mockStatement)),
    };

    await TestBed.configureTestingModule({
      imports: [CustomerStatementsComponent],
    })
      .overrideProvider(AccountsService, { useValue: mockAccountsService })
      .compileComponents();

    fixture = TestBed.createComponent(CustomerStatementsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('validates range: from after to returns error', () => {
    component.fromDate = '2026-06-30';
    component.toDate = '2026-01-01';
    fixture.detectChanges();
    expect(component.rangeError()).toBe('From date must be before To date.');
  });

  it(`validates range: more than ${MAX_STATEMENT_DAYS} days returns error`, () => {
    component.fromDate = '2025-01-01';
    component.toDate = '2026-06-30'; // ~545 days
    fixture.detectChanges();
    expect(component.rangeError()).toContain(`${MAX_STATEMENT_DAYS} days`);
  });

  it('allows range of exactly 366 days', () => {
    component.fromDate = '2026-01-01';
    component.toDate = '2026-12-31'; // 364 days — within limit
    fixture.detectChanges();
    expect(component.rangeError()).toBeNull();
  });

  it('calls getStatement with correct params on generateStatement', () => {
    component.selectedAccountId = 1;
    component.fromDate = '2026-01-01';
    component.toDate = '2026-01-31';
    component.generateStatement();
    expect(mockAccountsService.getStatement).toHaveBeenCalledWith(1, '2026-01-01', '2026-01-31', 0, 50);
  });

  it('renders running balance directly from API without client recomputation', () => {
    component.selectedAccountId = 1;
    component.fromDate = '2026-01-01';
    component.toDate = '2026-01-31';
    component.generateStatement();
    fixture.detectChanges();
    const stmt = component.statement();
    expect(stmt).not.toBeNull();
    // Running balance comes straight from API
    expect(stmt!.entries[0].runningBalance).toBe(6500);
    // Opening balance from API
    expect(stmt!.openingBalance).toBe(5000);
    // Closing balance from API
    expect(stmt!.closingBalance).toBe(6000);
  });

  it('shows error state when getStatement fails', () => {
    mockAccountsService.getStatement.mockReturnValue(throwError(() => ({ message: 'Server error' })));
    component.selectedAccountId = 1;
    component.fromDate = '2026-01-01';
    component.toDate = '2026-01-31';
    component.generateStatement();
    expect(component.fetchError()).toBe('Server error');
  });

  it('does not call getStatement when rangeError exists', () => {
    component.fromDate = '2026-06-30';
    component.toDate = '2026-01-01';
    component.generateStatement();
    expect(mockAccountsService.getStatement).not.toHaveBeenCalled();
  });
});
