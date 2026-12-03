import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { CustomerDashboardComponent } from './dashboard.component';
import {
  AccountsService,
  CustomersService,
  BeneficiariesService,
  SecurityService,
  NotificationsApiService,
  KycService,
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
    getTransactions: ReturnType<typeof vi.fn>;
  };
  let mockCustomersService: { getProfile: ReturnType<typeof vi.fn> };
  let mockBeneficiariesService: { list: ReturnType<typeof vi.fn>; prepareTransfer: ReturnType<typeof vi.fn> };
  let mockSecurityService: { getMpinStatus: ReturnType<typeof vi.fn> };
  let mockNotificationsApi: { unreadCount: ReturnType<typeof vi.fn>; refreshUnreadCount: ReturnType<typeof vi.fn> };
  let mockKycService: { getStatus: ReturnType<typeof vi.fn> };
  let mockDialog: { open: ReturnType<typeof vi.fn> };

  const mockProfile: CustomerProfile = {
    id: 1,
    userId: 10,
    fullName: 'Alice Johnson',
    phone: '+919876543210',
    status: 'KYC_APPROVED',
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
    },
    {
      id: 2,
      accountNumber: '100000000022',
      type: 'CURRENT',
      status: 'FROZEN',
      currency: 'INR',
      balance: 5000,
      createdAt: '2026-01-02T10:00:00Z',
    },
    {
      id: 3,
      accountNumber: '100000000033',
      type: 'SAVINGS',
      status: 'CLOSED',
      currency: 'INR',
      balance: 99999,
      createdAt: '2026-01-03T10:00:00Z',
    },
  ];

  const mockTxnsAcc1: TransactionItem[] = [
    {
      transactionId: 101,
      reference: 'TXN101',
      type: 'DEPOSIT',
      direction: 'CREDIT',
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
      type: 'TRANSFER',
      direction: 'DEBIT',
      amount: 200,
      balanceAfter: 5000,
      description: 'Rent Share',
      postedAt: '2026-01-11T09:30:00Z',
    },
  ];

  beforeEach(async () => {
    mockAccountsService = {
      getAccounts: vi.fn(),
      getMiniStatement: vi.fn(),
      getTransactions: vi.fn().mockReturnValue(of({ content: [], page: 0, size: 100, totalElements: 0, totalPages: 0 })),
    };
    mockCustomersService = { getProfile: vi.fn() };
    mockBeneficiariesService = {
      list: vi.fn().mockReturnValue(of([])),
      prepareTransfer: vi.fn(),
    };
    mockSecurityService = { getMpinStatus: vi.fn().mockReturnValue(of({ mpinSet: true })) };
    mockNotificationsApi = {
      unreadCount: vi.fn().mockReturnValue(0),
      refreshUnreadCount: vi.fn().mockReturnValue(of({ unreadCount: 0 })),
    };
    mockKycService = {
      getStatus: vi.fn().mockReturnValue(of({ customerStatus: 'KYC_APPROVED', simulated: true })),
    };
    mockDialog = { open: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [CustomerDashboardComponent],
      providers: [
        provideRouter([]),
        { provide: AccountsService, useValue: mockAccountsService },
        { provide: CustomersService, useValue: mockCustomersService },
        { provide: BeneficiariesService, useValue: mockBeneficiariesService },
        { provide: SecurityService, useValue: mockSecurityService },
        { provide: NotificationsApiService, useValue: mockNotificationsApi },
        { provide: KycService, useValue: mockKycService },
      ],
    })
      .overrideProvider(MatDialog, { useValue: mockDialog })
      .compileComponents();
  });

  it('renders greeting, total balance excluding closed accounts, signed activity, and no deposit/withdraw', () => {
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

    expect(component.totalBalance()).toBe(20000.5);
    expect(component.recentActivity().length).toBe(2);
    expect(component.recentActivity()[0].reference).toBe('TXN102');

    const text = fixture.nativeElement.textContent as string;
    const quickActionsText = fixture.nativeElement.querySelector('.quick-actions-bar')?.textContent as string;
    expect(text).toContain('Alice Johnson');
    expect(quickActionsText).toContain('Send money');
    expect(quickActionsText).toContain('Statements');
    expect(quickActionsText).toContain('Beneficiaries');
    expect(quickActionsText).not.toContain('Deposit');
    expect(quickActionsText).not.toContain('Withdraw');
    expect(text).toContain('+');
    expect(text).toContain('−');
  });

  it('renders onboarding tracker when KYC is pending', () => {
    mockCustomersService.getProfile.mockReturnValue(of({ ...mockProfile, status: 'KYC_PENDING' }));
    mockKycService.getStatus.mockReturnValue(of({ customerStatus: 'KYC_PENDING', simulated: true }));
    mockAccountsService.getAccounts.mockReturnValue(of([]));

    fixture = TestBed.createComponent(CustomerDashboardComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-onboarding-tracker')).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Transfers and account opening are locked');
  });

  it('renders error state when accounts API fails', () => {
    mockCustomersService.getProfile.mockReturnValue(of(mockProfile));
    mockAccountsService.getAccounts.mockReturnValue(throwError(() => ({ message: 'Server timeout' })));

    fixture = TestBed.createComponent(CustomerDashboardComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-error-state')).toBeTruthy();
  });

  it('opens account dialog from empty state', () => {
    mockCustomersService.getProfile.mockReturnValue(of(mockProfile));
    mockAccountsService.getAccounts.mockReturnValue(of([]));
    mockDialog.open.mockReturnValue({ afterClosed: () => of(null) });

    fixture = TestBed.createComponent(CustomerDashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    component.openAccountDialog();
    expect(mockDialog.open).toHaveBeenCalledWith(
      OpenAccountDialogComponent,
      expect.objectContaining({ width: '480px' })
    );
  });
});
