import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of, Subject } from 'rxjs';
import { AdminKycComponent } from './admin-kyc.component';
import { AdminService } from '../../../core/api/admin.service';
import { AuthService, NotificationService } from '../../../core';
import { NotificationsApiService } from '../../../core/api/notifications-api.service';
import { signal } from '@angular/core';

describe('AdminKycComponent', () => {
  let fixture: ComponentFixture<AdminKycComponent>;
  let component: AdminKycComponent;
  let liveSubject: Subject<{ id: number; type: string; title: string; message: string; read: boolean; createdAt: string }>;
  let isAdminSig: ReturnType<typeof signal<boolean>>;
  let isTellerSig: ReturnType<typeof signal<boolean>>;
  let mockAdminService: {
    pendingKycCount: ReturnType<typeof signal<number>>;
    getKycSubmissions: ReturnType<typeof vi.fn>;
    getPendingKycCount: ReturnType<typeof vi.fn>;
    getKycDocumentBlob: ReturnType<typeof vi.fn>;
    approveKyc: ReturnType<typeof vi.fn>;
    rejectKyc: ReturnType<typeof vi.fn>;
  };
  let mockNotification: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn>; info: ReturnType<typeof vi.fn> };
  let mockDialog: { open: ReturnType<typeof vi.fn> };

  const sampleSubmission = {
    id: 11,
    customerId: 4,
    customerName: 'Aarav Mehta',
    customerEmail: 'aarav@gmail.com',
    customerPhone: '9876543210',
    documentType: 'AADHAAR',
    maskedDocumentNumber: '********7777',
    hasDocument: true,
    documentFileName: 'aadhaar.png',
    documentContentType: 'image/png',
    documentSizeBytes: 2048,
    hasPan: true,
    panMasked: '******234F',
    ovdType: 'AADHAAR',
    ovdNumberMasked: '********7777',
    status: 'PENDING',
    submittedAt: '2026-12-05T08:00:00Z',
  };

  beforeEach(async () => {
    liveSubject = new Subject();
    isAdminSig = signal(true);
    isTellerSig = signal(false);

    mockAdminService = {
      pendingKycCount: signal(1),
      getKycSubmissions: vi.fn().mockReturnValue(of({ content: [sampleSubmission], page: 0, size: 50, totalElements: 1, totalPages: 1 })),
      getPendingKycCount: vi.fn().mockReturnValue(of({ pendingCount: 1 })),
      getKycDocumentBlob: vi.fn().mockReturnValue(of(new Blob(['png'], { type: 'image/png' }))),
      approveKyc: vi.fn().mockReturnValue(of({ ...sampleSubmission, status: 'APPROVED', emailDelivered: true })),
      rejectKyc: vi.fn().mockReturnValue(of({ ...sampleSubmission, status: 'REJECTED', rejectionReason: 'Blurry copy', emailDelivered: false, emailDeliveryError: 'SMTP not configured' })),
    };

    mockNotification = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
    mockDialog = { open: vi.fn().mockReturnValue({ afterClosed: () => of(true) }) };

    await TestBed.configureTestingModule({
      imports: [AdminKycComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: AdminService, useValue: mockAdminService },
        { provide: AuthService, useValue: { isAdmin: isAdminSig, isTeller: isTellerSig } },
        { provide: NotificationsApiService, useValue: { liveNotification$: liveSubject.asObservable() } },
        { provide: NotificationService, useValue: mockNotification },
      ],
    })
      .overrideProvider(MatDialog, { useValue: mockDialog })
      .compileComponents();

    fixture = TestBed.createComponent(AdminKycComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders pending KYC queue with customer details and pending count', () => {
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Aarav Mehta');
    expect(text).toContain('aarav@gmail.com');
    expect(text).toContain('1 Pending');
    expect(text).toContain('Approve & Open Savings');
  });

  it('refreshes queue dynamically when live KYC_SUBMITTED notification arrives', () => {
    expect(mockAdminService.getKycSubmissions).toHaveBeenCalledTimes(1);
    liveSubject.next({
      id: 99,
      type: 'KYC_SUBMITTED',
      title: 'New KYC',
      message: 'New submission',
      read: false,
      createdAt: '2026-12-05T08:05:00Z',
    });
    expect(mockAdminService.getKycSubmissions).toHaveBeenCalledTimes(2);
    expect(mockAdminService.getPendingKycCount).toHaveBeenCalledTimes(2);
  });

  it('keeps TELLER strictly read-only without approve/reject actions', () => {
    isAdminSig.set(false);
    isTellerSig.set(true);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Read-Only Teller View');
    expect(text).not.toContain('Approve & Open Savings');
    expect(text).toContain('Preview Document');
  });

  it('warns honestly when decision succeeds but email delivery fails', () => {
    component.openRejectModal(sampleSubmission);
    component.rejectForm.controls.reason.setValue('Blurry document upload');
    component.submitReject();

    expect(mockAdminService.rejectKyc).toHaveBeenCalledWith(11, 'Blurry document upload');
    expect(component.emailWarning()).toContain('SMTP not configured');
  });
});
