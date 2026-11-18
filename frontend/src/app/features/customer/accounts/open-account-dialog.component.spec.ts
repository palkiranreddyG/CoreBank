import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { OpenAccountDialogComponent } from './open-account-dialog.component';
import { AccountsService, Account } from '../../../core/api';

describe('OpenAccountDialogComponent', () => {
  let fixture: ComponentFixture<OpenAccountDialogComponent>;
  let component: OpenAccountDialogComponent;
  let mockAccountsService: {
    createAccount: ReturnType<typeof vi.fn>;
  };
  let mockDialogRef: {
    close: ReturnType<typeof vi.fn>;
  };

  const mockNewAccount: Account = {
    id: 5,
    accountNumber: '100000000005',
    type: 'SAVINGS',
    status: 'ACTIVE',
    currency: 'INR',
    balance: 0,
    createdAt: '2026-03-01T10:00:00Z',
    lastTransactionAt: null,
  };

  beforeEach(async () => {
    mockAccountsService = {
      createAccount: vi.fn(),
    };
    mockDialogRef = {
      close: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [OpenAccountDialogComponent],
      providers: [
        { provide: AccountsService, useValue: mockAccountsService },
        { provide: MatDialogRef, useValue: mockDialogRef },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OpenAccountDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('initializes with default SAVINGS type selected and valid form', () => {
    expect(component.form.valid).toBe(true);
    expect(component.form.controls.type.value).toBe('SAVINGS');
    expect(component.submitting()).toBe(false);
    expect(component.serverError()).toBeNull();
  });

  it('validates account type selection', () => {
    component.form.controls.type.setValue('' as unknown as 'SAVINGS');
    expect(component.form.invalid).toBe(true);
  });

  it('submits successfully and closes dialog with new account', () => {
    mockAccountsService.createAccount.mockReturnValue(of(mockNewAccount));

    component.form.controls.type.setValue('SAVINGS');
    component.onSubmit();

    expect(mockAccountsService.createAccount).toHaveBeenCalledWith({ type: 'SAVINGS' });
    expect(component.submitting()).toBe(false);
    expect(mockDialogRef.close).toHaveBeenCalledWith(mockNewAccount);
    expect(component.serverError()).toBeNull();
  });

  it('handles 422 error (e.g. max 5 accounts or suspended customer) with backend message', () => {
    const errorResponse = {
      status: 422,
      error: {
        code: 'ACCOUNT_LIMIT_EXCEEDED',
        status: 422,
        message: 'Customer has reached the maximum allowed limit of 5 non-closed accounts.',
        correlationId: 'test-corr-id',
      },
    };
    mockAccountsService.createAccount.mockReturnValue(throwError(() => errorResponse));

    component.onSubmit();
    fixture.detectChanges();

    expect(component.submitting()).toBe(false);
    expect(mockDialogRef.close).not.toHaveBeenCalled();
    expect(component.serverError()).toBe(
      'Customer has reached the maximum allowed limit of 5 non-closed accounts.'
    );

    const errorEl = fixture.nativeElement.querySelector('.dialog-error-msg');
    expect(errorEl?.textContent).toContain(
      'Customer has reached the maximum allowed limit of 5 non-closed accounts.'
    );
  });

  it('cancels dialog without creating account', () => {
    component.onCancel();
    expect(mockDialogRef.close).toHaveBeenCalledWith(null);
    expect(mockAccountsService.createAccount).not.toHaveBeenCalled();
  });
});
