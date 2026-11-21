import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { provideRouter, Router, ActivatedRoute } from '@angular/router';
import { AdminTransactionsComponent } from './admin-transactions.component';
import { AdminService } from '../../../core/api/admin.service';
import { AdminPage, AdminTransactionItem } from '../../../core/api/admin.models';

const mockPage: AdminPage<AdminTransactionItem> = {
  content: [
    { id: 1, reference: 'TXN001', type: 'DEPOSIT', amount: 5000, createdAt: '2026-11-01T10:00:00Z', sourceMaskedAccount: null, destinationMaskedAccount: '****6789' },
    { id: 2, reference: 'TXN002', type: 'WITHDRAWAL', amount: 1000, createdAt: '2026-11-02T12:00:00Z', sourceMaskedAccount: '****6789', destinationMaskedAccount: null },
  ],
  page: 0, size: 20, totalElements: 2, totalPages: 1,
};

describe('AdminTransactionsComponent', () => {
  let fixture: ComponentFixture<AdminTransactionsComponent>;
  let component: AdminTransactionsComponent;
  let mockAdminService: { getTransactions: ReturnType<typeof vi.fn> };
  let router: Router;

  beforeEach(async () => {
    mockAdminService = { getTransactions: vi.fn(() => of(mockPage)) };

    await TestBed.configureTestingModule({
      imports: [AdminTransactionsComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: () => null } } } },
      ],
    })
      .overrideProvider(AdminService, { useValue: mockAdminService })
      .compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockImplementation(() => Promise.resolve(true));

    fixture = TestBed.createComponent(AdminTransactionsComponent);
    component = fixture.componentInstance;
  });

  it('calls getTransactions with correct query params on init', () => {
    fixture.detectChanges();
    expect(mockAdminService.getTransactions).toHaveBeenCalledWith(
      expect.objectContaining({ page: 0, size: 20 })
    );
    expect(component.transactions().length).toBe(2);
  });

  it('applies type filter and reloads from page 0', () => {
    fixture.detectChanges();
    mockAdminService.getTransactions.mockClear();
    component.typeFilter = 'DEPOSIT';
    component.onFilterChange();
    expect(mockAdminService.getTransactions).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'DEPOSIT', page: 0 })
    );
  });

  it('applies date range filters', () => {
    fixture.detectChanges();
    mockAdminService.getTransactions.mockClear();
    component.fromDate = '2026-11-01';
    component.toDate = '2026-11-30';
    component.onFilterChange();
    expect(mockAdminService.getTransactions).toHaveBeenCalledWith(
      expect.objectContaining({ from: '2026-11-01', to: '2026-11-30' })
    );
  });

  it('shows error state on failure', () => {
    mockAdminService.getTransactions.mockReturnValue(throwError(() => ({ message: 'Network error' })));
    fixture.detectChanges();
    expect(component.error()).toBe('Network error');
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Network error');
  });

  it('shows empty state when no results', () => {
    mockAdminService.getTransactions.mockReturnValue(of({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }));
    fixture.detectChanges();
    expect(component.transactions().length).toBe(0);
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('No transactions found');
  });

  it('paginates by calling goToPage', () => {
    fixture.detectChanges();
    mockAdminService.getTransactions.mockClear();
    component.totalPages = 3;
    component.goToPage(1);
    expect(mockAdminService.getTransactions).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1 })
    );
  });
});
