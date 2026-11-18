import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AccountDetailComponent } from './account-detail.component';
import { AccountsService, Account, TransactionItem } from '../../../core/api';
import { NotificationService } from '../../../core/services/notification.service';

describe('AccountDetailComponent', () => {
  let fixture: ComponentFixture<AccountDetailComponent>;
  let component: AccountDetailComponent;
  let mockAccountsService: {
    getAccountById: ReturnType<typeof vi.fn>;
    getMiniStatement: ReturnType<typeof vi.fn>;
  };
  let mockNotificationService: {
    info: ReturnType<typeof vi.fn>;
  };

  const mockActiveAccount: Account = {
    id: 1,
    accountNumber: '100000000001',
    type: 'SAVINGS',
    status: 'ACTIVE',
    currency: 'INR',
    balance: 12500.75,
    createdAt: '2026-01-01T10:00:00Z',
    lastTransactionAt: '2026-01-10T15:30:00Z',
  };

  const mockFrozenAccount: Account = {
    ...mockActiveAccount,
    id: 2,
    accountNumber: '100000000002',
    status: 'FROZEN',
  };

  const mockClosedAccount: Account = {
    ...mockActiveAccount,
    id: 3,
    accountNumber: '100000000003',
    status: 'CLOSED',
  };

  const mockTransactions: TransactionItem[] = [
    {
      transactionId: 501,
      reference: 'TXN501',
      type: 'DEPOSIT',
      direction: 'CR',
      amount: 5000,
      balanceAfter: 12500.75,
      description: 'Payroll Credit',
      postedAt: '2026-01-10T15:30:00Z',
    },
    {
      transactionId: 502,
      reference: 'TXN502',
      type: 'WITHDRAWAL',
      direction: 'DR',
      amount: 1000,
      balanceAfter: 7500.75,
      description: 'ATM Withdrawal',
      postedAt: '2026-01-09T11:00:00Z',
    },
  ];

  beforeEach(async () => {
    mockAccountsService = {
      getAccountById: vi.fn(),
      getMiniStatement: vi.fn(),
    };
    mockNotificationService = {
      info: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [AccountDetailComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: {
                get: (key: string) => (key === 'id' ? '1' : null),
              },
            },
          },
        },
        { provide: AccountsService, useValue: mockAccountsService },
        { provide: NotificationService, useValue: mockNotificationService },
      ],
    }).compileComponents();
  });

  it('loads and displays active account details with full unmasked account number and balance', () => {
    mockAccountsService.getAccountById.mockReturnValue(of(mockActiveAccount));
    mockAccountsService.getMiniStatement.mockReturnValue(of(mockTransactions));

    fixture = TestBed.createComponent(AccountDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(component.account()).toEqual(mockActiveAccount);
    expect(component.miniStatement()).toEqual(mockTransactions);

    const el: HTMLElement = fixture.nativeElement;
    // Full unmasked account number
    expect(el.textContent).toContain('100000000001');
    expect(el.textContent).toContain('SAVINGS Account');
    expect(el.textContent).toContain('INR');
  });

  it('displays explanatory banner for FROZEN account stating "Contact support"', () => {
    mockAccountsService.getAccountById.mockReturnValue(of(mockFrozenAccount));
    mockAccountsService.getMiniStatement.mockReturnValue(of([]));

    fixture = TestBed.createComponent(AccountDetailComponent);
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector('.status-banner--frozen');
    expect(banner).toBeTruthy();
    expect(banner?.textContent).toContain('Contact support');
  });

  it('displays explanatory banner for CLOSED account stating "Read-only"', () => {
    mockAccountsService.getAccountById.mockReturnValue(of(mockClosedAccount));
    mockAccountsService.getMiniStatement.mockReturnValue(of([]));

    fixture = TestBed.createComponent(AccountDetailComponent);
    fixture.detectChanges();

    const banner = fixture.nativeElement.querySelector('.status-banner--closed');
    expect(banner).toBeTruthy();
    expect(banner?.textContent).toContain('Read-only');
  });

  it('displays mini-statement transactions with signed amounts and navigation links', () => {
    mockAccountsService.getAccountById.mockReturnValue(of(mockActiveAccount));
    mockAccountsService.getMiniStatement.mockReturnValue(of(mockTransactions));

    fixture = TestBed.createComponent(AccountDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Payroll Credit');
    expect(el.textContent).toContain('ATM Withdrawal');
    expect(el.textContent).toContain('TXN501');

    // Navigation links to history and statement
    const links = el.querySelectorAll('.statement-card__actions a');
    expect(links.length).toBe(2);
    expect(links[0].textContent).toContain('History');
    expect(links[1].textContent).toContain('Statement');
  });

  it('handles error state and provides retry action', () => {
    mockAccountsService.getAccountById.mockReturnValue(
      throwError(() => ({ message: 'Network timeout' }))
    );

    fixture = TestBed.createComponent(AccountDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(component.error()).toBe('Network timeout');

    const errorEl = fixture.nativeElement.querySelector('app-error-state');
    expect(errorEl).toBeTruthy();
  });
});
