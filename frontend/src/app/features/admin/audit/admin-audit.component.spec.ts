import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { provideRouter, Router, ActivatedRoute } from '@angular/router';
import { AdminAuditComponent } from './admin-audit.component';
import { AdminService } from '../../../core/api/admin.service';
import { AdminPage, AdminAuditItem } from '../../../core/api/admin.models';

const mockAuditPage: AdminPage<AdminAuditItem> = {
  content: [
    { id: 1, actorUserId: 1, action: 'FREEZE_ACCOUNT', entityType: 'Account', entityId: '42', details: { reason: 'Suspicious activity' }, correlationId: 'abc-123', createdAt: '2026-11-01T10:00:00Z' },
    { id: 2, actorUserId: 2, action: 'CLOSE_ACCOUNT', entityType: 'Account', entityId: '7', details: null, correlationId: 'def-456', createdAt: '2026-11-02T12:00:00Z' },
  ],
  page: 0, size: 20, totalElements: 2, totalPages: 1,
};

describe('AdminAuditComponent', () => {
  let fixture: ComponentFixture<AdminAuditComponent>;
  let component: AdminAuditComponent;
  let mockAdminService: { getAuditLogs: ReturnType<typeof vi.fn> };
  let router: Router;

  beforeEach(async () => {
    mockAdminService = { getAuditLogs: vi.fn(() => of(mockAuditPage)) };

    await TestBed.configureTestingModule({
      imports: [AdminAuditComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: () => null } } } },
      ],
    })
      .overrideProvider(AdminService, { useValue: mockAdminService })
      .compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockImplementation(() => Promise.resolve(true));

    fixture = TestBed.createComponent(AdminAuditComponent);
    component = fixture.componentInstance;
  });

  it('loads audit logs on init and displays them', () => {
    fixture.detectChanges();
    expect(mockAdminService.getAuditLogs).toHaveBeenCalledWith(expect.objectContaining({ page: 0, size: 20 }));
    expect(component.auditLogs().length).toBe(2);
  });

  it('applies action filter', () => {
    fixture.detectChanges();
    mockAdminService.getAuditLogs.mockClear();
    component.action = 'FREEZE_ACCOUNT';
    component.onFilterChange();
    expect(mockAdminService.getAuditLogs).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'FREEZE_ACCOUNT', page: 0 })
    );
  });

  it('applies actor filter', () => {
    fixture.detectChanges();
    mockAdminService.getAuditLogs.mockClear();
    component.onActorInput(5);
    // Wait for debounce would need timers; call directly instead:
    component.loadAuditLogs();
    expect(mockAdminService.getAuditLogs).toHaveBeenCalledWith(
      expect.objectContaining({ actor: 5 })
    );
  });

  it('toggles details expansion for an audit row', () => {
    fixture.detectChanges();
    expect(component.expandedId()).toBeNull();
    component.toggleDetails(1);
    expect(component.expandedId()).toBe(1);
    component.toggleDetails(1);
    expect(component.expandedId()).toBeNull();
  });

  it('formats details as pretty JSON', () => {
    fixture.detectChanges();
    const result = component.formatDetails({ reason: 'Suspicious activity' });
    expect(result).toContain('"reason"');
    expect(result).toContain('Suspicious activity');
  });

  it('shows No audit records found when empty', () => {
    mockAdminService.getAuditLogs.mockReturnValue(of({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('No audit records found');
  });

  it('shows error state on failure', () => {
    mockAdminService.getAuditLogs.mockReturnValue(throwError(() => ({ message: 'Audit error' })));
    fixture.detectChanges();
    expect(component.error()).toBe('Audit error');
  });
});
