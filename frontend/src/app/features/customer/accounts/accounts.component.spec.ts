import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { CustomerAccountsComponent } from './accounts.component';
import { AccountsService, CustomersService, Account } from '../../../core/api';
import { NotificationService } from '../../../core/services/notification.service';
import { OpenAccountDialogComponent } from './open-account-dialog.component';

describe('CustomerAccountsComponent', () => {
  let fixture: ComponentFixture<CustomerAccountsComponent>;
  let component: CustomerAccountsComponent;
  let mockAccountsService: {
    getAccounts: ReturnType<typeof vi.fn>;
  };
  let mockDialog: {
    open: ReturnType<typeof vi.fn>;
  };
  let mockNotificationService: {
    success: ReturnType<typeof vi.fn>;
  };

  const mockAccounts: Account[] = [
    {
      id: 1,
      accountNumber: '100000000001',
      type: 'SAVINGS',
      status: 'ACTIVE',
      currency: 'INR',
      balance: 10500,
      createdAt: '2026-01-01T10:00:00Z',
      lastTransactionAt: '2026-01-05T12:00:00Z',
    },
    {
      id: 2,
      accountNumber: '100000000002',
      type: 'CURRENT',
      status: 'FROZEN',
      currency: 'INR',
      balance: 2000,
      createdAt: '2026-01-02T10:00:00Z',
      lastTransactionAt: null,
    },
    {
      id: 3,
      accountNumber: '100000000003',
      type: 'SAVINGS',
      status: 'CLOSED',
      currency: 'INR',
      balance: 0,
      createdAt: '2026-01-03T10:00:00Z',
      lastTransactionAt: null,
    },
  ];

  beforeEach(async () => {
    mockAccountsService = {
      getAccounts: vi.fn(),
    };
    mockDialog = {
      open: vi.fn(),
    };
    mockNotificationService = {
      success: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [CustomerAccountsComponent],
      providers: [
        provideRouter([]),
        { provide: AccountsService, useValue: mockAccountsService },
        {
          provide: CustomersService,
          useValue: { getProfile: vi.fn().mockReturnValue(of({ status: 'KYC_APPROVED' })) },
        },
        { provide: NotificationService, useValue: mockNotificationService },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: {
                get: (key: string) => (key === 'open' ? null : null),
              },
            },
          },
        },
      ],
    })
    .overrideProvider(MatDialog, { useValue: mockDialog })
    .compileComponents();
  });

  it('loads and renders accounts list with status chips, balance, and notices', () => {
    mockAccountsService.getAccounts.mockReturnValue(of(mockAccounts));

    fixture = TestBed.createComponent(CustomerAccountsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(component.accounts().length).toBe(3);

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('SAVINGS Account');
    expect(el.textContent).toContain('CURRENT Account');

    // Status notices for frozen & closed
    expect(el.textContent).toContain('Account frozen');
    expect(el.textContent).toContain('Account closed');
  });

  it('displays empty state when customer has no accounts', () => {
    mockAccountsService.getAccounts.mockReturnValue(of([]));

    fixture = TestBed.createComponent(CustomerAccountsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    const emptyState = fixture.nativeElement.querySelector('app-empty-state');
    expect(emptyState).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('No accounts yet');
  });

  it('displays error state with retry on fetch failure', () => {
    mockAccountsService.getAccounts.mockReturnValue(
      throwError(() => ({ message: 'Failed to fetch accounts' }))
    );

    fixture = TestBed.createComponent(CustomerAccountsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(component.error()).toBe('Failed to fetch accounts');

    const errorState = fixture.nativeElement.querySelector('app-error-state');
    expect(errorState).toBeTruthy();
  });

  it('opens OpenAccountDialogComponent on button click', () => {
    mockAccountsService.getAccounts.mockReturnValue(of(mockAccounts));
    mockDialog.open.mockReturnValue({
      afterClosed: () => of(null),
    });

    fixture = TestBed.createComponent(CustomerAccountsComponent);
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
