import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { provideRouter } from '@angular/router';
import { AdminDashboardComponent } from './admin-dashboard.component';
import { AdminService } from '../../../core/api/admin.service';
import { AdminStats, MonthlySummaryItem, TopAccountItem } from '../../../core/api/admin.models';

const mockStats: AdminStats = {
  totalCustomers: 150,
  activeAccounts: 240,
  frozenAccounts: 6,
  closedAccounts: 12,
  totalCustomerBalance: 12500000.5,
  transactionsToday: 78,
  transactionsThisMonth: 1840,
  depositsToday: 450000,
  withdrawalsToday: 210000,
};

const mockMonthly: MonthlySummaryItem[] = [
  { month: 1, depositCount: 40, depositTotal: 500000, withdrawalCount: 20, withdrawalTotal: 200000, transferCount: 15, transferTotal: 100000 },
  { month: 2, depositCount: 50, depositTotal: 700000, withdrawalCount: 30, withdrawalTotal: 300000, transferCount: 25, transferTotal: 150000 },
];

const mockTopAccounts: TopAccountItem[] = [
  { rank: 1, accountId: 1, accountNumber: '********1011', customerName: 'Apex Logistics', volume: 3200000, entryCount: 88 },
  { rank: 2, accountId: 2, accountNumber: '********2022', customerName: 'Zenith Retail', volume: 1850000, entryCount: 54 },
];

describe('AdminDashboardComponent', () => {
  let fixture: ComponentFixture<AdminDashboardComponent>;
  let component: AdminDashboardComponent;
  let mockAdminService: {
    getStats: ReturnType<typeof vi.fn>;
    getMonthlySummary: ReturnType<typeof vi.fn>;
    getTopAccounts: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockAdminService = {
      getStats: vi.fn(() => of(mockStats)),
      getMonthlySummary: vi.fn(() => of(mockMonthly)),
      getTopAccounts: vi.fn(() => of(mockTopAccounts)),
    };

    await TestBed.configureTestingModule({
      imports: [AdminDashboardComponent],
      providers: [
        provideRouter([]),
      ],
    })
      .overrideProvider(AdminService, { useValue: mockAdminService })
      .compileComponents();

    fixture = TestBed.createComponent(AdminDashboardComponent);
    component = fixture.componentInstance;
  });

  it('loads stats, monthly summary, and top accounts on init', () => {
    fixture.detectChanges();
    expect(mockAdminService.getStats).toHaveBeenCalled();
    expect(mockAdminService.getMonthlySummary).toHaveBeenCalled();
    expect(mockAdminService.getTopAccounts).toHaveBeenCalledWith(5);

    expect(component.stats()).toEqual(mockStats);
    expect(component.monthlySummary().length).toBe(2);
    expect(component.topAccounts().length).toBe(2);
    expect(component.loading()).toBe(false);
  });

  it('computes proportional heights for monthly chart bars', () => {
    fixture.detectChanges();
    const bars = component.chartBars();
    expect(bars.length).toBe(2);
    expect(bars[0].monthName).toBe('Jan');
    expect(bars[1].monthName).toBe('Feb');
    // Month 2 has highest value (700000), so its depositPct should be 100
    expect(bars[1].depositPct).toBe(100);
  });

  it('displays top accounts ranking data', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Apex Logistics');
    expect(el.textContent).toContain('Zenith Retail');
  });

  it('renders error state when admin API call fails and allows retry', () => {
    mockAdminService.getStats.mockReturnValue(throwError(() => ({ message: 'Forbidden' })));
    fixture.detectChanges();
    expect(component.error()).toBe('Forbidden');
    expect(component.loading()).toBe(false);

    // Test retry
    mockAdminService.getStats.mockReturnValue(of(mockStats));
    component.loadData();
    expect(component.error()).toBeNull();
  });
});
