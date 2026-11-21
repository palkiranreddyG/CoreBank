import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AdminReconciliationComponent } from './admin-reconciliation.component';
import { AdminService } from '../../../core/api/admin.service';
import { ReconciliationResponse } from '../../../core/api/admin.models';

const mockOk: ReconciliationResponse = {
  status: 'OK',
  accountsChecked: 150,
  transactionsChecked: 3200,
  mismatches: [],
};

const mockMismatch: ReconciliationResponse = {
  status: 'MISMATCH',
  accountsChecked: 150,
  transactionsChecked: 3200,
  mismatches: ['Account 42: balance 5000 != ledger sum 4999', 'Account 7: unbalanced transaction TXN099'],
};

describe('AdminReconciliationComponent', () => {
  let fixture: ComponentFixture<AdminReconciliationComponent>;
  let component: AdminReconciliationComponent;
  let mockAdminService: { runReconciliation: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    mockAdminService = { runReconciliation: vi.fn(() => of(mockOk)) };

    await TestBed.configureTestingModule({
      imports: [AdminReconciliationComponent],
      providers: [],
    })
      .overrideProvider(AdminService, { useValue: mockAdminService })
      .compileComponents();

    fixture = TestBed.createComponent(AdminReconciliationComponent);
    component = fixture.componentInstance;
  });

  it('renders Run Reconciliation button and no result initially', () => {
    fixture.detectChanges();
    expect(component.result()).toBeNull();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Run Reconciliation');
  });

  it('calls runReconciliation and shows OK banner', () => {
    fixture.detectChanges();
    component.runReconciliation();
    fixture.detectChanges();
    expect(mockAdminService.runReconciliation).toHaveBeenCalled();
    expect(component.result()?.status).toBe('OK');
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('All Checks Passed');
  });

  it('shows MISMATCH banner with mismatch list', () => {
    mockAdminService.runReconciliation.mockReturnValue(of(mockMismatch));
    fixture.detectChanges();
    component.runReconciliation();
    fixture.detectChanges();
    expect(component.result()?.status).toBe('MISMATCH');
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Mismatches Detected');
    expect(el.textContent).toContain('Account 42');
  });

  it('displays accounts and transactions checked count', () => {
    fixture.detectChanges();
    component.runReconciliation();
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('150 accounts checked');
    expect(el.textContent).toContain('3200 transactions checked');
  });

  it('shows error state on API failure', () => {
    mockAdminService.runReconciliation.mockReturnValue(throwError(() => ({ message: 'Recon failed' })));
    fixture.detectChanges();
    component.runReconciliation();
    fixture.detectChanges();
    expect(component.error()).toBe('Recon failed');
  });

  it('records lastRunAt timestamp after successful run', () => {
    fixture.detectChanges();
    expect(component.lastRunAt()).toBeNull();
    component.runReconciliation();
    expect(component.lastRunAt()).toBeInstanceOf(Date);
  });
});
