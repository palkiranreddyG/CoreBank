import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { AccountActionDialogComponent, AccountActionDialogData } from './account-action-dialog.component';
import { AdminService } from '../../../core/api/admin.service';
import { AdminAccountResponse } from '../../../core/api/admin.models';

describe('AccountActionDialogComponent', () => {
  let fixture: ComponentFixture<AccountActionDialogComponent>;
  let component: AccountActionDialogComponent;
  let mockDialogRef: { close: ReturnType<typeof vi.fn> };
  let mockAdminService: {
    freezeAccount: ReturnType<typeof vi.fn>;
    unfreezeAccount: ReturnType<typeof vi.fn>;
    closeAccount: ReturnType<typeof vi.fn>;
  };

  const defaultData: AccountActionDialogData = {
    accountId: 10,
    accountNumber: '100000000016',
    customerName: 'Alice Demo',
    balance: 5000,
    action: 'FREEZE',
  };

  const setup = async (data: AccountActionDialogData = defaultData) => {
    mockDialogRef = { close: vi.fn() };
    mockAdminService = {
      freezeAccount: vi.fn(() => of({ id: 10, accountNumber: '100000000016', status: 'FROZEN' } as AdminAccountResponse)),
      unfreezeAccount: vi.fn(() => of({ id: 10, accountNumber: '100000000016', status: 'ACTIVE' } as AdminAccountResponse)),
      closeAccount: vi.fn(() => of({ id: 10, accountNumber: '100000000016', status: 'CLOSED' } as AdminAccountResponse)),
    };

    await TestBed.configureTestingModule({
      imports: [AccountActionDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: mockDialogRef },
        { provide: MAT_DIALOG_DATA, useValue: data },
      ],
    })
      .overrideProvider(AdminService, { useValue: mockAdminService })
      .compileComponents();

    fixture = TestBed.createComponent(AccountActionDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  it('initializes with invalid form requiring min 5 chars reason', async () => {
    await setup();
    expect(component.form.valid).toBe(false);

    component.form.controls.reason.setValue('abcd'); // 4 chars
    expect(component.form.valid).toBe(false);
    expect(component.form.controls.reason.hasError('minlength')).toBe(true);

    component.form.controls.reason.setValue('abcde'); // 5 chars
    expect(component.form.valid).toBe(true);
  });

  it('submits freeze action with valid reason and closes with success', async () => {
    await setup({ ...defaultData, action: 'FREEZE' });
    component.form.controls.reason.setValue('Suspicious high-frequency transactions');
    component.onSubmit();

    expect(mockAdminService.freezeAccount).toHaveBeenCalledWith(10, 'Suspicious high-frequency transactions');
    expect(mockDialogRef.close).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });

  it('submits unfreeze action with valid reason', async () => {
    await setup({ ...defaultData, action: 'UNFREEZE' });
    component.form.controls.reason.setValue('Customer identity verified at physical branch');
    component.onSubmit();

    expect(mockAdminService.unfreezeAccount).toHaveBeenCalledWith(10, 'Customer identity verified at physical branch');
    expect(mockDialogRef.close).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });

  it('displays irreversible warning banner for CLOSE action', async () => {
    await setup({ ...defaultData, action: 'CLOSE', balance: 0 });
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('irreversible');
    expect(el.textContent).toContain('exactly ₹0.00');
  });

  it('handles 422 error and displays backend error message inline without closing dialog', async () => {
    await setup({ ...defaultData, action: 'CLOSE', balance: 150 });
    mockAdminService.closeAccount.mockReturnValue(
      throwError(() => ({
        status: 422,
        error: { message: 'Account cannot be closed with non-zero balance: 150.00' },
      }))
    );

    component.form.controls.reason.setValue('Closing requested by customer');
    component.onSubmit();

    expect(component.errorMessage()).toBe('Account cannot be closed with non-zero balance: 150.00');
    expect(mockDialogRef.close).not.toHaveBeenCalled();

    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Account cannot be closed with non-zero balance: 150.00');
  });
});
