import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { CustomerPaymentsComponent } from './payments.component';
import {
  AccountsService,
  PaymentsService,
  Account,
  TransactionResponse,
  TransferResponse,
} from '../../../core/api';
import { IdempotencyService } from '../../../core/services/idempotency.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';

describe('CustomerPaymentsComponent', () => {
  let fixture: ComponentFixture<CustomerPaymentsComponent>;
  let component: CustomerPaymentsComponent;
  let mockAccountsService: {
    getAccounts: ReturnType<typeof vi.fn>;
  };
  let mockPaymentsService: {
    deposit: ReturnType<typeof vi.fn>;
    withdraw: ReturnType<typeof vi.fn>;
    transfer: ReturnType<typeof vi.fn>;
  };
  let mockIdempotencyService: {
    getKey: ReturnType<typeof vi.fn>;
    renew: ReturnType<typeof vi.fn>;
  };
  let mockNotificationService: {
    success: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
  };
  let mockDialog: {
    open: ReturnType<typeof vi.fn>;
  };

  const mockActiveAccounts: Account[] = [
    {
      id: 1,
      accountNumber: '100000000016',
      type: 'SAVINGS',
      status: 'ACTIVE',
      currency: 'INR',
      balance: 10000,
      createdAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 2,
      accountNumber: '100000000024',
      type: 'CURRENT',
      status: 'ACTIVE',
      currency: 'INR',
      balance: 5000,
      createdAt: '2026-01-02T00:00:00Z',
    },
    {
      id: 3,
      accountNumber: '100000000032',
      type: 'SAVINGS',
      status: 'CLOSED',
      currency: 'INR',
      balance: 0,
      createdAt: '2026-01-03T00:00:00Z',
    },
  ];

  const mockTransferSuccess: TransferResponse = {
    transactionId: 201,
    reference: 'TXN-TRF-201',
    type: 'TRANSFER',
    amount: 1500,
    fromAccountId: 1,
    toMaskedAccount: '••••••••0023',
    balanceAfter: 8500,
    createdAt: '2026-02-01T10:00:00Z',
  };

  const mockDepositSuccess: TransactionResponse = {
    transactionId: 202,
    reference: 'TXN-DEP-202',
    type: 'DEPOSIT',
    amount: 2000,
    balanceAfter: 12000,
    createdAt: '2026-02-01T11:00:00Z',
  };

  beforeEach(async () => {
    mockAccountsService = {
      getAccounts: vi.fn().mockReturnValue(of(mockActiveAccounts)),
    };
    mockPaymentsService = {
      deposit: vi.fn(),
      withdraw: vi.fn(),
      transfer: vi.fn(),
    };
    mockIdempotencyService = {
      getKey: vi.fn().mockReturnValue('initial-key-111'),
      renew: vi.fn().mockReturnValue('renewed-key-222'),
    };
    mockNotificationService = {
      success: vi.fn(),
      error: vi.fn(),
    };
    mockDialog = {
      open: vi.fn().mockReturnValue({
        afterClosed: () => of(true),
      }),
    };

    await TestBed.configureTestingModule({
      imports: [CustomerPaymentsComponent],
      providers: [
        provideRouter([]),
        { provide: AccountsService, useValue: mockAccountsService },
        { provide: PaymentsService, useValue: mockPaymentsService },
        { provide: IdempotencyService, useValue: mockIdempotencyService },
        { provide: NotificationService, useValue: mockNotificationService },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: {
                get: (key: string) => (key === 'action' ? 'transfer' : null),
              },
            },
          },
        },
      ],
    })
      .overrideProvider(MatDialog, { useValue: mockDialog })
      .compileComponents();

    fixture = TestBed.createComponent(CustomerPaymentsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('Form Validation', () => {
    it('initializes with active source accounts excluding closed accounts', () => {
      expect(component.activeAccounts().length).toBe(2);
      expect(component.form.controls.sourceAccountId.value).toBe(1);
    });

    it('validates amount: required, >0, max 2 decimals, max 200000.00', () => {
      component.form.controls.amount.setValue('');
      expect(component.form.controls.amount.invalid).toBe(true);

      component.form.controls.amount.setValue('0');
      expect(component.form.controls.amount.invalid).toBe(true);

      component.form.controls.amount.setValue('100.555');
      expect(component.form.controls.amount.invalid).toBe(true);

      component.form.controls.amount.setValue('200000.01');
      expect(component.form.controls.amount.invalid).toBe(true);

      component.form.controls.amount.setValue('1500.50');
      expect(component.form.controls.amount.valid).toBe(true);
    });

    it('validates transfer destination account: 12 digits and Luhn checksum', () => {
      component.switchTab('TRANSFER');

      // Invalid format
      component.form.controls.toAccountNumber.setValue('12345');
      expect(component.form.controls.toAccountNumber.invalid).toBe(true);

      // 12 digits but invalid Luhn
      component.form.controls.toAccountNumber.setValue('100000000014');
      expect(component.form.controls.toAccountNumber.hasError('luhn')).toBe(true);

      // Valid 12 digits with correct Luhn
      component.form.controls.toAccountNumber.setValue('100000000024');
      expect(component.form.controls.toAccountNumber.valid).toBe(true);
    });

    it('rejects transfer destination identical to source account', () => {
      component.switchTab('TRANSFER');
      component.form.controls.sourceAccountId.setValue(1); // Account 100000000016
      component.form.controls.toAccountNumber.setValue('100000000016');

      expect(component.form.controls.toAccountNumber.hasError('sameAccount')).toBe(true);
    });
  });

  describe('Idempotency & Execution Flow', () => {
    it('does not display success view before backend returns 2xx', () => {
      expect(component.successResult()).toBeNull();
      const receipt = fixture.nativeElement.querySelector('.success-card');
      expect(receipt).toBeNull();
    });

    it('submits transfer, prompts confirmation dialog, and shows success view on 2xx', () => {
      mockPaymentsService.transfer.mockReturnValue(of(mockTransferSuccess));

      component.form.controls.sourceAccountId.setValue(1);
      component.form.controls.toAccountNumber.setValue('100000000024');
      component.form.controls.amount.setValue('1500.00');

      component.onFormSubmit();

      expect(mockDialog.open).toHaveBeenCalledWith(
        ConfirmDialogComponent,
        expect.objectContaining({
          data: expect.objectContaining({
            title: expect.stringContaining('Transfer'),
          }),
        })
      );

      expect(mockPaymentsService.transfer).toHaveBeenCalled();
      expect(component.successResult()).toEqual(mockTransferSuccess);
      expect(component.submitting()).toBe(false);

      fixture.detectChanges();
      const el: HTMLElement = fixture.nativeElement;
      expect(el.textContent).toContain('TXN-TRF-201');
      expect(el.textContent).toContain('Transaction Completed');
    });

    it('reuses the same idempotency key on retry after 409 or 503 error', () => {
      mockPaymentsService.deposit.mockReturnValue(
        throwError(() => ({
          status: 503,
          error: { message: 'Service unavailable' },
        }))
      );

      component.switchTab('DEPOSIT');
      component.form.controls.amount.setValue('500.00');

      const initialKey = component.currentIdempotencyKey();

      component.submitPayment(false);

      expect(component.canRetry()).toBe(true);
      expect(component.errorMessage()).toContain('service is temporarily unavailable');

      // Now click Retry
      mockPaymentsService.deposit.mockReturnValue(of(mockDepositSuccess));
      component.submitPayment(true);

      // Verify the SAME idempotency key was passed
      expect(mockPaymentsService.deposit).toHaveBeenLastCalledWith(
        1,
        expect.anything(),
        initialKey
      );
    });

    it('renews idempotency key after successful transaction when making another', () => {
      component.handleSuccess(mockDepositSuccess);
      expect(component.successResult()).toEqual(mockDepositSuccess);

      component.resetFormForAnother();

      expect(mockIdempotencyService.renew).toHaveBeenCalled();
      expect(component.currentIdempotencyKey()).toBe('renewed-key-222');
      expect(component.successResult()).toBeNull();
      expect(component.form.controls.amount.value).toBe('');
    });

    it('maps 422 INSUFFICIENT_FUNDS to clear inline message', () => {
      mockPaymentsService.withdraw.mockReturnValue(
        throwError(() => ({
          status: 422,
          error: { code: 'INSUFFICIENT_FUNDS', message: 'Not enough balance' },
        }))
      );

      component.switchTab('WITHDRAW');
      component.form.controls.amount.setValue('9000.00');
      component.submitPayment(false);

      expect(component.errorMessage()).toContain('Insufficient balance');
      expect(component.canRetry()).toBe(false);
    });

    it('maps network timeout to status unknown message retaining key', () => {
      mockPaymentsService.deposit.mockReturnValue(
        throwError(() => ({
          status: 0,
          message: 'Network connection timeout',
        }))
      );

      component.switchTab('DEPOSIT');
      component.form.controls.amount.setValue('100.00');
      component.submitPayment(false);

      expect(component.errorMessage()).toContain(
        'Status unknown, check your history before retrying'
      );
      expect(component.canRetry()).toBe(true);
    });

    it('prevents double-submission when already in-flight', () => {
      component.submitting.set(true);

      component.submitPayment(false);

      expect(mockPaymentsService.deposit).not.toHaveBeenCalled();
      expect(mockPaymentsService.withdraw).not.toHaveBeenCalled();
      expect(mockPaymentsService.transfer).not.toHaveBeenCalled();
    });
  });
});
