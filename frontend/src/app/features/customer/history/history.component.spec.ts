import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';

import { CustomerHistoryComponent } from './history.component';
import { AccountsService } from '../../../core/api/accounts.service';
import { Account, TransactionPage, TransactionItem } from '../../../core/api/account.models';

const mockAccounts: Account[] = [
  { id: 1, accountNumber: '100000000016', type: 'SAVINGS', status: 'ACTIVE', currency: 'INR', balance: 10000, createdAt: '2026-01-01T00:00:00Z' },
];

const makeTx = (id: number, dir: 'CR' | 'DR'): TransactionItem => ({
  transactionId: id,
  reference: `REF-${id}`,
  type: 'DEPOSIT',
  direction: dir,
  amount: 100,
  balanceAfter: 1000,
  postedAt: '2026-01-15T10:00:00Z',
});

const mockPage: TransactionPage = {
  content: [makeTx(1, 'CR'), makeTx(2, 'DR')],
  page: 0,
  size: 20,
  totalElements: 2,
  totalPages: 1,
};

describe('CustomerHistoryComponent', () => {
  let fixture: ComponentFixture<CustomerHistoryComponent>;
  let component: CustomerHistoryComponent;
  let mockAccountsService: {
    accounts: ReturnType<typeof vi.fn>;
    getAccounts: ReturnType<typeof vi.fn>;
    getTransactions: ReturnType<typeof vi.fn>;
  };
  let mockRouter: { navigate: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    mockAccountsService = {
      accounts: vi.fn(() => mockAccounts),
      getAccounts: vi.fn(() => of(mockAccounts)),
      getTransactions: vi.fn(() => of(mockPage)),
    };
    mockRouter = { navigate: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [CustomerHistoryComponent],
    })
      .overrideProvider(AccountsService, { useValue: mockAccountsService })
      .overrideProvider(Router, { useValue: mockRouter })
      .overrideProvider(ActivatedRoute, {
        useValue: { snapshot: { queryParamMap: { get: () => null } } },
      })
      .compileComponents();

    fixture = TestBed.createComponent(CustomerHistoryComponent);
    component = fixture.componentInstance;
  });

  it('calls getAccounts on init and loads transactions for first account', () => {
    fixture.detectChanges();
    expect(mockAccountsService.getAccounts).toHaveBeenCalled();
    expect(mockAccountsService.getTransactions).toHaveBeenCalledWith(1, expect.objectContaining({ sort: 'desc', page: 0 }));
  });

  it('builds query with active filters', () => {
    fixture.detectChanges();
    component.fromDate = '2026-01-01';
    component.toDate = '2026-01-31';
    component.typeFilter = 'DEPOSIT';
    component.sortDir = 'asc';
    component.onFilterChange();
    expect(mockAccountsService.getTransactions).toHaveBeenLastCalledWith(
      1,
      expect.objectContaining({ from: '2026-01-01', to: '2026-01-31', type: 'DEPOSIT', sort: 'asc' })
    );
  });

  it('syncs filters to URL query params', () => {
    fixture.detectChanges();
    component.fromDate = '2026-02-01';
    component.toDate = '2026-02-28';
    component.onFilterChange();
    expect(mockRouter.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: expect.objectContaining({ from: '2026-02-01', to: '2026-02-28' }) })
    );
  });

  it('resets page to 0 on filter change', () => {
    fixture.detectChanges();
    component.currentPage.set(3);
    component.onFilterChange();
    expect(component.currentPage()).toBe(0);
  });

  it('shows transactions after successful load', () => {
    fixture.detectChanges();
    expect(component.transactions().length).toBe(2);
    expect(component.totalElements()).toBe(2);
  });

  it('sets error state on failed load', () => {
    mockAccountsService.getTransactions.mockReturnValue(throwError(() => ({ message: 'Network error' })));
    fixture.detectChanges();
    expect(component.error()).toBe('Network error');
  });

  it('clears filters and reloads', () => {
    fixture.detectChanges();
    component.fromDate = '2026-01-01';
    component.typeFilter = 'DEPOSIT';
    component.clearFilters();
    expect(component.fromDate).toBe('');
    expect(component.typeFilter).toBe('');
    expect(mockAccountsService.getTransactions).toHaveBeenLastCalledWith(1, expect.objectContaining({ sort: 'desc' }));
  });

  it('advances page when goToPage called', () => {
    fixture.detectChanges();
    component.goToPage(2);
    expect(component.currentPage()).toBe(2);
    expect(mockAccountsService.getTransactions).toHaveBeenLastCalledWith(1, expect.objectContaining({ page: 2 }));
  });
});
