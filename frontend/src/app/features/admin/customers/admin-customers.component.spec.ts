import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { provideRouter, Router, ActivatedRoute } from '@angular/router';
import { AdminCustomersComponent } from './admin-customers.component';
import { AdminService } from '../../../core/api/admin.service';
import { AdminPage, AdminCustomerItem } from '../../../core/api/admin.models';

const mockCustomerPage: AdminPage<AdminCustomerItem> = {
  content: [
    { id: 1, fullName: 'Alice Demo', email: 'a***@example.com', phone: '******1234', status: 'ACTIVE', createdAt: '2026-01-01T00:00:00Z', accountCount: 2 },
    { id: 2, fullName: 'Bob Trader', email: 'b***@example.com', phone: '******5678', status: 'SUSPENDED', createdAt: '2026-01-10T00:00:00Z', accountCount: 1 },
  ],
  page: 0,
  size: 20,
  totalElements: 2,
  totalPages: 1,
};

describe('AdminCustomersComponent', () => {
  let fixture: ComponentFixture<AdminCustomersComponent>;
  let component: AdminCustomersComponent;
  let mockAdminService: {
    getCustomers: ReturnType<typeof vi.fn>;
  };
  let router: Router;

  beforeEach(async () => {
    mockAdminService = {
      getCustomers: vi.fn(() => of(mockCustomerPage)),
    };

    await TestBed.configureTestingModule({
      imports: [AdminCustomersComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: {
                get: (k: string) => (k === 'q' ? 'Alice' : null),
              },
            },
          },
        },
      ],
    })
      .overrideProvider(AdminService, { useValue: mockAdminService })
      .compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockImplementation(() => Promise.resolve(true));

    fixture = TestBed.createComponent(AdminCustomersComponent);
    component = fixture.componentInstance;
  });

  it('reads initial query params from URL and loads customers', () => {
    fixture.detectChanges();
    expect(component.searchTerm).toBe('Alice');
    expect(mockAdminService.getCustomers).toHaveBeenCalledWith(
      expect.objectContaining({ q: 'Alice', page: 0, size: 20 })
    );
    expect(component.customers().length).toBe(2);
  });

  it('debounces search input by 300ms before querying backend', () => {
    vi.useFakeTimers();
    fixture.detectChanges();
    mockAdminService.getCustomers.mockClear();

    component.onSearchInput('Bob');
    // Before 300ms, should not have called service yet
    vi.advanceTimersByTime(100);
    expect(mockAdminService.getCustomers).not.toHaveBeenCalled();

    // Advance remaining 200ms
    vi.advanceTimersByTime(200);
    expect(mockAdminService.getCustomers).toHaveBeenCalledWith(
      expect.objectContaining({ q: 'Bob', page: 0 })
    );
    vi.useRealTimers();
  });

  it('updates status filter and reloads from page 0', () => {
    fixture.detectChanges();
    mockAdminService.getCustomers.mockClear();

    component.statusFilter = 'SUSPENDED';
    component.onFilterChange();

    expect(mockAdminService.getCustomers).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'SUSPENDED', page: 0 })
    );
  });

  it('navigates pagination and syncs URL', () => {
    fixture.detectChanges();
    component.goToPage(1);

    expect(mockAdminService.getCustomers).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1 })
    );
    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: expect.objectContaining({ page: '1' }) })
    );
  });

  it('displays empty state when no customers match', () => {
    mockAdminService.getCustomers.mockReturnValue(of({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }));
    fixture.detectChanges();
    component.loadCustomers();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('No customers found');
  });

  it('displays error state on failure and provides retry', () => {
    mockAdminService.getCustomers.mockReturnValue(throwError(() => ({ message: 'Server down' })));
    fixture.detectChanges();

    expect(component.error()).toBe('Server down');
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Failed to load customers');
  });
});
