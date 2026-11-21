import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AdminInterestComponent } from './admin-interest.component';
import { AdminService } from '../../../core/api/admin.service';
import { MatDialog } from '@angular/material/dialog';
import { InterestConfigResponse, InterestRunResult, InterestReportResponse } from '../../../core/api/admin.models';

const mockConfigs: InterestConfigResponse[] = [
  { id: 2, annualRate: 4.5, effectiveFrom: '2026-11-01', createdAt: '2026-11-01T00:00:00Z' },
  { id: 1, annualRate: 3.5, effectiveFrom: '2026-01-01', createdAt: '2026-01-01T00:00:00Z' },
];

const mockRunResult: InterestRunResult = { processed: 10, credited: 8, skipped: 1, failed: 1, totalInterest: 2500 };

const mockReport: InterestReportResponse = {
  month: '2026-10',
  accruals: [{ id: 1, accountId: 1, accountNumber: '****1234', averageDailyBalance: 100000, rate: 4.5, interestAmount: 375, status: 'CREDITED' }],
  totals: { creditedCount: 1, totalInterest: 375, skippedCount: 0, failedCount: 0 },
};

describe('AdminInterestComponent', () => {
  let fixture: ComponentFixture<AdminInterestComponent>;
  let component: AdminInterestComponent;
  let mockAdminService: {
    getInterestConfigs: ReturnType<typeof vi.fn>;
    setInterestConfig: ReturnType<typeof vi.fn>;
    runInterest: ReturnType<typeof vi.fn>;
    getInterestReport: ReturnType<typeof vi.fn>;
  };
  let mockDialog: { open: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    mockAdminService = {
      getInterestConfigs: vi.fn(() => of(mockConfigs)),
      setInterestConfig: vi.fn(() => of(mockConfigs[0])),
      runInterest: vi.fn(() => of(mockRunResult)),
      getInterestReport: vi.fn(() => of(mockReport)),
    };
    mockDialog = {
      open: vi.fn(() => ({ afterClosed: () => of(true) })),
    };

    await TestBed.configureTestingModule({
      imports: [AdminInterestComponent],
      providers: [],
    })
      .overrideProvider(AdminService, { useValue: mockAdminService })
      .overrideProvider(MatDialog, { useValue: mockDialog })
      .compileComponents();

    fixture = TestBed.createComponent(AdminInterestComponent);
    component = fixture.componentInstance;
  });

  it('loads interest configs on init', () => {
    fixture.detectChanges();
    expect(mockAdminService.getInterestConfigs).toHaveBeenCalled();
    expect(component.configs().length).toBe(2);
    expect(component.configs()[0].annualRate).toBe(4.5);
  });

  it('validates rate form: requires annualRate and effectiveFrom', () => {
    fixture.detectChanges();
    component.rateForm.setValue({ annualRate: null, effectiveFrom: '' });
    expect(component.rateForm.invalid).toBe(true);
  });

  it('validates rate form: rejects rate > 100', () => {
    fixture.detectChanges();
    component.rateForm.patchValue({ annualRate: 150 });
    expect(component.rateForm.get('annualRate')?.errors?.['max']).toBeTruthy();
  });

  it('validates rate form: rejects past effective dates', () => {
    fixture.detectChanges();
    component.rateForm.patchValue({ annualRate: 4.5, effectiveFrom: '2020-01-01' });
    expect(component.rateForm.get('effectiveFrom')?.errors?.['pastDate']).toBeTruthy();
  });

  it('opens confirmation dialog before running interest', () => {
    fixture.detectChanges();
    component.runMonth = '2026-10';
    component.confirmRun();
    expect(mockDialog.open).toHaveBeenCalled();
  });

  it('runs interest and shows result after confirmation', () => {
    fixture.detectChanges();
    component.runMonth = '2026-10';
    component.confirmRun();
    expect(mockAdminService.runInterest).toHaveBeenCalledWith({ month: '2026-10' });
    expect(component.runResult()?.credited).toBe(8);
    expect(component.runResult()?.totalInterest).toBe(2500);
  });

  it('does NOT run interest without dialog confirmation', () => {
    mockDialog.open = vi.fn(() => ({ afterClosed: () => of(false) }));
    fixture.detectChanges();
    component.runMonth = '2026-10';
    component.confirmRun();
    expect(mockAdminService.runInterest).not.toHaveBeenCalled();
  });

  it('shows run error on failure', () => {
    mockAdminService.runInterest.mockReturnValue(throwError(() => ({ message: 'Job failed' })));
    fixture.detectChanges();
    component.runMonth = '2026-10';
    component.runInterest();
    expect(component.runError()).toBe('Job failed');
  });

  it('loads and displays monthly interest report', () => {
    fixture.detectChanges();
    component.reportMonth = '2026-10';
    component.loadReport();
    expect(mockAdminService.getInterestReport).toHaveBeenCalledWith('2026-10');
    expect(component.report()?.month).toBe('2026-10');
    expect(component.reportItems().length).toBe(1);
  });
});
