import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of, Subject } from 'rxjs';
import { signal } from '@angular/core';
import { CustomerShellComponent } from './customer-shell.component';
import { AuthService, CustomersService, AccountsService, NotificationService } from '../../core';
import { NotificationsApiService } from '../../core/api/notifications-api.service';

describe('CustomerShellComponent', () => {
  let fixture: ComponentFixture<CustomerShellComponent>;
  let component: CustomerShellComponent;
  let profileSig: ReturnType<typeof signal<any>>;
  let mockCustomers: { profile: typeof profileSig; getProfile: ReturnType<typeof vi.fn>; acknowledgeOnboarding: ReturnType<typeof vi.fn>; completeProfile: ReturnType<typeof vi.fn> };
  let mockAccounts: { getAccounts: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    profileSig = signal(null);
    mockCustomers = {
      profile: profileSig,
      getProfile: vi.fn(),
      acknowledgeOnboarding: vi.fn(),
      completeProfile: vi.fn(),
    };
    mockAccounts = { getAccounts: vi.fn().mockReturnValue(of([])) };

    await TestBed.configureTestingModule({
      imports: [CustomerShellComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({ id: 1, email: 'cust@gmail.com', roles: ['CUSTOMER'] }),
            accessToken: () => 'tok',
            logout: () => of({ message: 'ok' }),
            clearSession: vi.fn(),
          },
        },
        { provide: CustomersService, useValue: mockCustomers },
        { provide: AccountsService, useValue: mockAccounts },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn(), info: vi.fn() } },
        {
          provide: NotificationsApiService,
          useValue: {
            unreadCount: signal(0),
            liveNotification$: new Subject().asObservable(),
            refreshUnreadCount: () => of({ unreadCount: 0 }),
            connectStream: vi.fn(),
            disconnectStream: vi.fn(),
            resetUnreadCount: vi.fn(),
          },
        },
      ],
    }).compileComponents();
  });

  it('hides sidebar and normal dashboard while customer onboarding is incomplete', () => {
    mockCustomers.getProfile.mockImplementation(() => {
      const p = { id: 1, userId: 1, fullName: 'Aarav', phone: '9876543210', status: 'EMAIL_VERIFIED', onboardingAcknowledged: false };
      profileSig.set(p);
      return of(p);
    });

    fixture = TestBed.createComponent(CustomerShellComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.onboardingGateActive()).toBe(true);
    expect(fixture.nativeElement.querySelector('mat-sidenav')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-onboarding-tracker')).toBeTruthy();
  });

  it('shows sidebar with hamburger toggle after onboarding is approved and acknowledged', () => {
    mockCustomers.getProfile.mockImplementation(() => {
      const p = { id: 1, userId: 1, fullName: 'Aarav', phone: '9876543210', status: 'KYC_APPROVED', onboardingAcknowledged: true };
      profileSig.set(p);
      return of(p);
    });

    fixture = TestBed.createComponent(CustomerShellComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.onboardingGateActive()).toBe(false);
    expect(fixture.nativeElement.querySelector('mat-sidenav')).toBeTruthy();
    const menuBtn = fixture.nativeElement.querySelector('.shell-topbar__menu-btn') as HTMLButtonElement;
    expect(menuBtn).toBeTruthy();
    expect(component.drawerOpened()).toBe(true);
    menuBtn.click();
    fixture.detectChanges();
    expect(component.drawerOpened()).toBe(false);
  });

  it('shows normal dashboard and sidebar for existing ACTIVE customers with acknowledged onboarding', () => {
    mockCustomers.getProfile.mockImplementation(() => {
      const p = { id: 2, userId: 109, fullName: 'Alice Sharma', phone: '9810001001', status: 'ACTIVE', onboardingAcknowledged: true };
      profileSig.set(p);
      return of(p);
    });

    fixture = TestBed.createComponent(CustomerShellComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.onboardingGateActive()).toBe(false);
    expect(fixture.nativeElement.querySelector('app-onboarding-tracker')).toBeNull();
    expect(fixture.nativeElement.querySelector('mat-sidenav')).toBeTruthy();
  });
});
