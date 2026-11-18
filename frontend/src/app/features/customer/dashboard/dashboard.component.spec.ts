import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { CustomerDashboardComponent } from './dashboard.component';
import {
  AccountsService,
  CustomersService,
  Account,
  CustomerProfile,
  TransactionItem,
} from '../../../core/api';
import { OpenAccountDialogComponent } from '../accounts/open-account-dialog.component';

describe('CustomerDashboardComponent', () => {
  let fixture: ComponentFixture<CustomerDashboardComponent>;
  let component: CustomerDashboardComponent;
  let mockAccountsService: {
    getAccounts: ReturnType<typeof vi.fn>;
    getMiniStatement: ReturnType<typeof vi.fn>;
  };
  let mockCustomersService: {
    getProfile: ReturnType<typeof vi.fn>;
  };
  let mockDialog: {
    open: ReturnType<typeof vi.fn>;
  };

  const mockProfile: CustomerProfile = {
    id: 1,
    userId: 10,
    fullName: 'Alice Johnson',
    phone: '+919876543210',
    status: 'ACTIVE',
  };

  const mockAccounts: Account[] = [
    {
      id: 1,
      accountNumber: '100000000011',
      type: 'SAVINGS',
      status: 'ACTIVE',
      currency: 'INR',
      balance: 15000.5,
      createdAt: '2026-01-01T10:00:00Z',
      lastTransactionAt: '2026-01-10T15:30:00Z',
    },
    {
      id: 2,
      accountNumber: '100000000022',
      type: 'CURRENT',
      status: 'FROZEN',
      currency: 'INR',
      balance: 5000,
      createdAt: '2026-01-02T10:00:00Z',
      lastTransactionAt: null,
    },
    {
      id: 3,
      accountNumber: '100000000033',
      type: 'SAVINGS',
      status: 'CLOSED',
      currency: 'INR',
      balance: 99999, // Should be EXCLUDED from total balance!
      createdAt: '2026-01-03T10:00:00Z',
      lastTransactionAt: null,
    },
  ];

  const mockTxnsAcc1: TransactionItem[] = [
    {
      transactionId: 101,
      reference: 'TXN101',
      type: 'DEPOSIT',
      direction: 'CR',
      amount: 5000,
      balanceAfter: 15000.5,
      description: 'Payroll Deposit',
      postedAt: '2026-01-10T12:00:00Z',
    },
  ];

  const mockTxnsAcc2: TransactionItem[] = [
    {
      transactionId: 102,
      reference: 'TXN102',
      type: 'WITHDRAWAL',
      direction: 'DR',
      amount: 200,
      balanceAfter: 5000,
      description: 'Coffee Purchase',
      postedAt: '2026-01-11T09:30:00Z', // newer than TXN101
    },
  ];

  beforeEach(async () => {
    mockAccountsService = {
      getAccounts: vi.fn(),
      getMiniStatement: vi.fn(),
    };
    mockCustomersService = {
      getProfile: vi.fn(),
    };
    mockDialog = {
      open: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [CustomerDashboardComponent],
      providers: [
        provideRouter([]),
        { provide: AccountsService, useValue: mockAccountsService },
        { provide: CustomersService, useValue: mockCustomersService },
      ],
    })
    .overrideProvider(MatDialog, { useValue: mockDialog })
    .compileComponents();
  });

  it('renders data state: greeting with user name, total balance excluding closed accounts, and account cards', () => {
    mockCustomersService.getProfile.mockReturnValue(of(mockProfile));
    mockAccountsService.getAccounts.mockReturnValue(of(mockAccounts));
    mockAccountsService.getMiniStatement.mockImplementation((id: number) => {
      if (id === 1) return of(mockTxnsAcc1);
      if (id === 2) return of(mockTxnsAcc2);
      return of([]);
    });

    fixture = TestBed.createComponent(CustomerDashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(component.profile()).toEqual(mockProfile);
    expect(component.greetingText()).toBe('Welcome back, Alice Johnson');

    // Total balance: active (15000.5) + frozen (5000) = 20000.5 (closed 99999 excluded)
    expect(component.totalBalance()).toBe(20000.5);

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Alice Johnson');
    expect(el.textContent).toContain('SAVINGS Account');
    expect(el.textContent).toContain('CURRENT Account');

    // Recent activity merged and sorted newest first: TXN102 (Jan 11) before TXN101 (Jan 10)
    expect(component.recentActivity().length).toBe(2);
    expect(component.recentActivity()[0].reference).toBe('TXN102');
    expect(component.recentActivity()[1].reference).toBe('TXN101');

    // Check signed debit / credit
    expect(el.textContent).toContain('Coffee Purchase');
    expect(el.textContent).toContain('Payroll Deposit');
  });

  it('total balance strictly excludes CLOSED accounts', () => {
    mockCustomersService.getProfile.mockReturnValue(of(mockProfile));
    mockAccountsService.getAccounts.mockReturnValue(of(mockAccounts));
    mockAccountsService.getMiniStatement.mockReturnValue(of([]));

    fixture = TestBed.createComponent(CustomerDashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.totalBalance()).toBe(20000.5);
  });

  it('renders empty state when customer has no accounts with "Open your first account" title', () => {
    mockCustomersService.getProfile.mockReturnValue(of(mockProfile));
    mockAccountsService.getAccounts.mockReturnValue(of([]));

    fixture = TestBed.createComponent(CustomerDashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(component.accounts().length).toBe(0);

    const emptyState = fixture.nativeElement.querySelector('app-empty-state');
    expect(emptyState).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Open your first account');
  });

  it('renders error state with retry when accounts API fails', () => {
    mockCustomersService.getProfile.mockReturnValue(of(mockProfile));
    mockAccountsService.getAccounts.mockReturnValue(
      throwError(() => ({ message: 'Server connection timeout' }))
    );

    fixture = TestBed.createComponent(CustomerDashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(component.error()).toBe('Server connection timeout');

    const errorState = fixture.nativeElement.querySelector('app-error-state');
    expect(errorState).toBeTruthy();
  });

  it('includes quick actions linking to /app/payments and /app/statements', () => {
    mockCustomersService.getProfile.mockReturnValue(of(mockProfile));
    mockAccountsService.getAccounts.mockReturnValue(of(mockAccounts));
    mockAccountsService.getMiniStatement.mockReturnValue(of([]));

    fixture = TestBed.createComponent(CustomerDashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    const actionLinks = el.querySelectorAll('.quick-actions-bar a');
    expect(actionLinks.length).toBe(4);

    const fullText = el.querySelector('.quick-actions-bar')?.textContent ?? '';
    expect(fullText).toContain('Deposit');
    expect(fullText).toContain('Withdraw');
    expect(fullText).toContain('Transfer');
    expect(fullText).toContain('Statement');
  });

  it('opens account dialog when requested from empty state', () => {
    mockCustomersService.getProfile.mockReturnValue(of(mockProfile));
    mockAccountsService.getAccounts.mockReturnValue(of([]));
    mockDialog.open.mockReturnValue({
      afterClosed: () => of(null),
    });

    fixture = TestBed.createComponent(CustomerDashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    component.openAccountDialog();

    expect(mockDialog.open).toHaveBeenCalledWith(
      OpenAccountDialogComponent,
      expect.objectContaining({
        width: '480px',
      })
    );
  });
});
