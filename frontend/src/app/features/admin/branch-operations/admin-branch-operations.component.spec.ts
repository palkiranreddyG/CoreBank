import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { AdminBranchOperationsComponent } from './admin-branch-operations.component';
import { AdminService } from '../../../core/api/admin.service';
import { IdempotencyService, NotificationService } from '../../../core';
import { AdminAccountItem } from '../../../core/api/admin.models';

describe('AdminBranchOperationsComponent', () => {
  let fixture: ComponentFixture<AdminBranchOperationsComponent>;
  let component: AdminBranchOperationsComponent;
  let mockAdminService: {
    getAccounts: ReturnType<typeof vi.fn>;
    branchDeposit: ReturnType<typeof vi.fn>;
    branchWithdrawal: ReturnType<typeof vi.fn>;
  };
  let mockDialog: { open: ReturnType<typeof vi.fn> };

  const activeCustomerAccount: AdminAccountItem = {
    id: 10,
    accountNumber: '100000000016',
    customerName: 'Alice Sharma',
    kind: 'CUSTOMER',
    type: 'SAVINGS',
    status: 'ACTIVE',
    balance: 25000,
    createdAt: '2026-01-01T00:00:00Z',
  };

  const systemAccount: AdminAccountItem = {
    id: 1,
    accountNumber: '000000000001',
    customerName: '',
    kind: 'SYSTEM',
    type: 'CASH_CLEARING',
    status: 'ACTIVE',
    balance: 0,
    createdAt: '2026-01-01T00:00:00Z',
  };

  beforeEach(async () => {
    mockAdminService = {
      getAccounts: vi.fn().mockReturnValue(
        of({ content: [activeCustomerAccount, systemAccount], page: 0, size: 10, totalElements: 2, totalPages: 1 })
      ),
      branchDeposit: vi.fn().mockReturnValue(
        of({
          transactionId: 101,
          reference: 'TXN-BR-101',
          type: 'DEPOSIT',
          amount: 5000,
          balanceAfter: 30000,
          paymentMethod: 'CASH',
          receiptReference: 'BR-DEP-ABC123',
          performedBy: 2,
          createdAt: '2026-12-06T12:00:00Z',
        })
      ),
      branchWithdrawal: vi.fn().mockReturnValue(
        of({
          transactionId: 102,
          reference: 'TXN-BR-102',
          type: 'WITHDRAWAL',
          amount: 2000,
          balanceAfter: 23000,
          paymentMethod: 'CHEQUE',
          receiptReference: 'BR-WDR-XYZ789',
          performedBy: 2,
          createdAt: '2026-12-06T12:05:00Z',
        })
      ),
    };
    mockDialog = { open: vi.fn().mockReturnValue({ afterClosed: () => of(true) }) };

    await TestBed.configureTestingModule({
      imports: [AdminBranchOperationsComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: AdminService, useValue: mockAdminService },
        { provide: IdempotencyService, useValue: { renew: () => 'idem-key-1' } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn(), info: vi.fn() } },
      ],
    })
      .overrideProvider(MatDialog, { useValue: mockDialog })
      .compileComponents();

    fixture = TestBed.createComponent(AdminBranchOperationsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('filters out SYSTEM accounts and selects customer account for branch operations', () => {
    expect(component.searchResults()).toHaveLength(1);
    expect(component.searchResults()[0].accountNumber).toBe('100000000016');

    component.selectAccount(activeCustomerAccount);
    fixture.detectChanges();
    expect(component.selectedAccount()?.id).toBe(10);
    expect(fixture.nativeElement.textContent).toContain('Alice Sharma');
  });

  it('posts branch deposit and updates receipt and selected account balance', () => {
    component.selectAccount(activeCustomerAccount);
    component.form.patchValue({
      amount: '5000',
      paymentMethod: 'CASH',
      receiptReference: 'BR-DEP-ABC123',
      remarks: 'Cash counter slip',
    });
    component.onSubmit();

    expect(mockAdminService.branchDeposit).toHaveBeenCalledWith(
      10,
      { amount: 5000, paymentMethod: 'CASH', receiptReference: 'BR-DEP-ABC123', remarks: 'Cash counter slip' },
      'idem-key-1'
    );
    expect(component.receipt()?.balanceAfter).toBe(30000);
    expect(component.selectedAccount()?.balance).toBe(30000);
  });

  it('posts branch withdrawal and surfaces 422 insufficient funds errors', () => {
    component.selectAccount(activeCustomerAccount);
    component.setOperationType('WITHDRAWAL');
    component.form.patchValue({
      amount: '2000',
      paymentMethod: 'CHEQUE',
      receiptReference: 'BR-WDR-XYZ789',
    });
    component.onSubmit();

    expect(mockAdminService.branchWithdrawal).toHaveBeenCalledWith(
      10,
      { amount: 2000, paymentMethod: 'CHEQUE', receiptReference: 'BR-WDR-XYZ789', remarks: undefined },
      'idem-key-1'
    );
    expect(component.receipt()?.type).toBe('WITHDRAWAL');

    mockAdminService.branchWithdrawal.mockReturnValueOnce(
      throwError(() => ({ status: 422, message: 'Insufficient balance for branch withdrawal' }))
    );
    component.form.patchValue({ amount: '99999', receiptReference: 'BR-WDR-FAIL01' });
    component.onSubmit();
    expect(component.errorBanner()).toContain('Insufficient balance');
  });
});
