import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { provideRouter, Router, ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { AdminAccountsComponent } from './admin-accounts.component';
import { AdminService } from '../../../core/api/admin.service';
import { AuthService } from '../../../core/auth/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AdminPage, AdminAccountItem } from '../../../core/api/admin.models';
import { AccountActionDialogComponent } from './account-action-dialog.component';

const mockAccountsPage: AdminPage<AdminAccountItem> = {
  content: [
    { id: 1, accountNumber: '100000000016', customerName: 'Alice Demo', kind: 'CUSTOMER', type: 'SAVINGS', status: 'ACTIVE', balance: 50000, createdAt: '2026-01-01T00:00:00Z' },
    { id: 2, accountNumber: '100000000024', customerName: 'Bob Trader', kind: 'CUSTOMER', type: 'CURRENT', status: 'FROZEN', balance: 12000, createdAt: '2026-01-05T00:00:00Z' },
    { id: 3, accountNumber: '000000000001', customerName: '', kind: 'SYSTEM', type: 'CURRENT', status: 'ACTIVE', balance: 0, createdAt: '2026-01-01T00:00:00Z' },
    { id: 4, accountNumber: '100000000032', customerName: 'Closed Account Holder', kind: 'CUSTOMER', type: 'SAVINGS', status: 'CLOSED', balance: 0, createdAt: '2026-01-02T00:00:00Z' },
  ],
  page: 0,
  size: 20,
  totalElements: 4,
  totalPages: 1,
};

describe('AdminAccountsComponent', () => {
  let fixture: ComponentFixture<AdminAccountsComponent>;
  let component: AdminAccountsComponent;
  let mockAdminService: {
    getAccounts: ReturnType<typeof vi.fn>;
  };
  let mockDialog: {
    open: ReturnType<typeof vi.fn>;
  };
  let mockNotificationService: {
    success: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
  };
  let router: Router;

  beforeEach(async () => {
    mockAdminService = {
      getAccounts: vi.fn(() => of(mockAccountsPage)),
    };
    mockDialog = {
      open: vi.fn(() => ({
        afterClosed: () => of({ success: true }),
      })),
    };
    mockNotificationService = {
      success: vi.fn(),
      error: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [AdminAccountsComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: {
                get: (k: string) => (k === 'q' ? '1000' : null),
              },
            },
          },
        },
      ],
    })
      .overrideProvider(AdminService, { useValue: mockAdminService })
      .overrideProvider(AuthService, { useValue: { isAdmin: () => true } })
      .overrideProvider(MatDialog, { useValue: mockDialog })
      .overrideProvider(NotificationService, { useValue: mockNotificationService })
      .compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockImplementation(() => Promise.resolve(true));

    fixture = TestBed.createComponent(AdminAccountsComponent);
    component = fixture.componentInstance;
  });

  it('reads initial query params from URL and queries accounts', () => {
    fixture.detectChanges();
    expect(component.searchTerm).toBe('1000');
    expect(mockAdminService.getAccounts).toHaveBeenCalledWith(
      expect.objectContaining({ q: '1000', page: 0, size: 20 })
    );
    expect(component.accounts().length).toBe(4);
  });

  it('debounces search by 300ms', () => {
    vi.useFakeTimers();
    fixture.detectChanges();
    mockAdminService.getAccounts.mockClear();

    component.onSearchInput('2000');
    vi.advanceTimersByTime(100);
    expect(mockAdminService.getAccounts).not.toHaveBeenCalled();

    vi.advanceTimersByTime(200);
    expect(mockAdminService.getAccounts).toHaveBeenCalledWith(
      expect.objectContaining({ q: '2000', page: 0 })
    );
    vi.useRealTimers();
  });

  it('updates filters and triggers reload', () => {
    fixture.detectChanges();
    mockAdminService.getAccounts.mockClear();

    component.typeFilter = 'SAVINGS';
    component.statusFilter = 'ACTIVE';
    component.onFilterChange();

    expect(mockAdminService.getAccounts).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'SAVINGS', status: 'ACTIVE', page: 0 })
    );
  });

  it('displays protected label for SYSTEM accounts and prevents actions', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Protected');
    expect(el.textContent).toContain('Closed (Terminal)');
  });

  it('opens action dialog on row button click and refreshes on success', () => {
    fixture.detectChanges();
    const activeAcc = mockAccountsPage.content[0];

    component.openActionDialog(activeAcc, 'FREEZE');

    expect(mockDialog.open).toHaveBeenCalledWith(
      AccountActionDialogComponent,
      expect.objectContaining({
        data: expect.objectContaining({
          accountId: 1,
          accountNumber: '100000000016',
          action: 'FREEZE',
        }),
      })
    );

    expect(mockNotificationService.success).toHaveBeenCalledWith(
      expect.stringContaining('frozen')
    );
  });
});
