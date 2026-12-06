import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { of, throwError } from 'rxjs';
import { CustomerPaymentsComponent } from './payments.component';
import {
  AccountsService,
  PaymentsService,
  BeneficiariesService,
  CustomersService,
  SecurityService,
  NotificationsApiService,
  Account,
  TransferResponse,
} from '../../../core/api';
import { IdempotencyService } from '../../../core/services/idempotency.service';
import { NotificationService } from '../../../core';

describe('CustomerPaymentsComponent (v2 Send Money Stepper)', () => {
  let fixture: ComponentFixture<CustomerPaymentsComponent>;
  let component: CustomerPaymentsComponent;
  let mockAccountsService: { getAccounts: ReturnType<typeof vi.fn> };
  let mockPaymentsService: { verifyRecipient: ReturnType<typeof vi.fn>; transfer: ReturnType<typeof vi.fn> };
  let mockBeneficiariesService: { list: ReturnType<typeof vi.fn>; add: ReturnType<typeof vi.fn>; prepareTransfer: ReturnType<typeof vi.fn> };
  let mockCustomersService: { getProfile: ReturnType<typeof vi.fn> };
  let mockSecurityService: { getMpinStatus: ReturnType<typeof vi.fn> };
  let mockNotificationsApi: { refreshUnreadCount: ReturnType<typeof vi.fn> };
  let mockIdempotencyService: { getKey: ReturnType<typeof vi.fn>; renew: ReturnType<typeof vi.fn> };

  const activeAccounts: Account[] = [
    {
      id: 1,
      accountNumber: '100000000016',
      type: 'SAVINGS',
      status: 'ACTIVE',
      currency: 'INR',
      balance: 25000,
      createdAt: '2026-01-01T00:00:00Z',
    },
  ];

  const mockSuccess: TransferResponse = {
    transactionId: 201,
    reference: 'TXN-TRF-201',
    type: 'TRANSFER',
    amount: 1500,
    fromAccountId: 1,
    toMaskedAccount: '****0024',
    balanceAfter: 23500,
    createdAt: '2026-02-01T10:00:00Z',
  };

  beforeEach(async () => {
    mockAccountsService = { getAccounts: vi.fn().mockReturnValue(of(activeAccounts)) };
    mockPaymentsService = { verifyRecipient: vi.fn(), transfer: vi.fn() };
    mockBeneficiariesService = { list: vi.fn().mockReturnValue(of([])), add: vi.fn(), prepareTransfer: vi.fn() };
    mockCustomersService = { getProfile: vi.fn().mockReturnValue(of({ status: 'KYC_APPROVED' })) };
    mockSecurityService = { getMpinStatus: vi.fn().mockReturnValue(of({ mpinSet: true })) };
    mockNotificationsApi = { refreshUnreadCount: vi.fn().mockReturnValue(of({ unreadCount: 0 })) };
    mockIdempotencyService = {
      getKey: vi.fn().mockReturnValue('idem-key-111'),
      renew: vi.fn().mockReturnValue('idem-key-222'),
    };

    await TestBed.configureTestingModule({
      imports: [CustomerPaymentsComponent],
      providers: [
        provideRouter([]),
        { provide: AccountsService, useValue: mockAccountsService },
        { provide: PaymentsService, useValue: mockPaymentsService },
        { provide: BeneficiariesService, useValue: mockBeneficiariesService },
        { provide: CustomersService, useValue: mockCustomersService },
        { provide: SecurityService, useValue: mockSecurityService },
        { provide: NotificationsApiService, useValue: mockNotificationsApi },
        { provide: IdempotencyService, useValue: mockIdempotencyService },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn(), info: vi.fn() } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: { get: () => null } } },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CustomerPaymentsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('starts at recipient step without deposit or withdraw tabs', () => {
    expect(component.stepIndex()).toBe(0);
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Send Money');
    expect(text).not.toContain('Deposit');
    expect(text).not.toContain('Withdraw');
  });

  it('verifies valid Luhn recipient and advances through review, MPIN, and success receipt', () => {
    mockPaymentsService.verifyRecipient.mockReturnValue(
      of({ registeredName: 'Bob Mehta', maskedAccountNumber: '****0024', verificationToken: 'tok-123' })
    );
    mockPaymentsService.transfer.mockReturnValue(of(mockSuccess));

    component.recipientForm.controls.toAccountNumber.setValue('100000000024');
    component.verifyRecipient();
    expect(component.verifiedRecipient()?.registeredName).toBe('Bob Mehta');

    component.goToAmount();
    expect(component.stepIndex()).toBe(1);

    component.amountForm.patchValue({ fromAccountId: 1, amount: '1500', description: 'Rent' });
    component.goToReview();
    expect(component.stepIndex()).toBe(2);

    component.enterMpinStep();
    expect(component.stepIndex()).toBe(3);
    expect(component.activeIdempotencyKey()).toBe('idem-key-222');

    component.mpinForm.controls.mpin.setValue('482916');
    component.submitTransfer();

    expect(mockPaymentsService.transfer).toHaveBeenCalledWith(
      expect.objectContaining({
        fromAccountId: 1,
        toAccountNumber: '100000000024',
        amount: 1500,
        verificationToken: 'tok-123',
        mpin: '482916',
      }),
      'idem-key-222'
    );
    expect(component.resultState()).toBe('SUCCESS');
    expect(component.transferResult()?.reference).toBe('TXN-TRF-201');
  });

  it('shows generic Recipient unavailable on 422 and rate limit message on 429', () => {
    mockPaymentsService.verifyRecipient.mockReturnValueOnce(
      throwError(() => ({ status: 422, code: 'RECIPIENT_UNAVAILABLE', message: 'Unavailable' }))
    );
    component.recipientForm.controls.toAccountNumber.setValue('100000000024');
    component.verifyRecipient();
    expect(component.verifyError()).toBe('Recipient unavailable');

    mockPaymentsService.verifyRecipient.mockReturnValueOnce(
      throwError(() => ({ status: 429, code: 'RATE_LIMIT', message: 'Slow down' }))
    );
    component.verifyRecipient();
    expect(component.verifyRateLimited()).toBe(true);
  });

  it('retains Idempotency-Key on 503 unknown status and transitions to UNKNOWN', () => {
    mockPaymentsService.verifyRecipient.mockReturnValue(
      of({ registeredName: 'Bob Mehta', maskedAccountNumber: '****0024', verificationToken: 'tok-123' })
    );
    mockPaymentsService.transfer.mockReturnValue(
      throwError(() => ({ status: 503, message: 'Service unavailable' }))
    );

    component.recipientForm.controls.toAccountNumber.setValue('100000000024');
    component.verifyRecipient();
    component.goToAmount();
    component.amountForm.patchValue({ fromAccountId: 1, amount: '500' });
    component.goToReview();
    component.enterMpinStep();
    component.mpinForm.controls.mpin.setValue('482916');
    component.submitTransfer();

    expect(component.resultState()).toBe('UNKNOWN');
    expect(component.activeIdempotencyKey()).toBe('idem-key-222');
  });

  it('shows REJECTED state on wrong MPIN or lockout (422 / 429)', () => {
    mockPaymentsService.verifyRecipient.mockReturnValue(
      of({ registeredName: 'Bob Mehta', maskedAccountNumber: '****0024', verificationToken: 'tok-123' })
    );
    mockPaymentsService.transfer.mockReturnValue(
      throwError(() => ({ status: 422, code: 'INVALID_MPIN', message: 'Invalid transaction MPIN.' }))
    );

    component.recipientForm.controls.toAccountNumber.setValue('100000000024');
    component.verifyRecipient();
    component.goToAmount();
    component.amountForm.patchValue({ fromAccountId: 1, amount: '500' });
    component.goToReview();
    component.enterMpinStep();
    component.mpinForm.controls.mpin.setValue('999999');
    component.submitTransfer();

    expect(component.resultState()).toBe('REJECTED');
    expect(component.canRetryMpin()).toBe(true);
  });
});
