import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { AdminCustomerDetailComponent } from './admin-customer-detail.component';
import { AdminService } from '../../../core/api/admin.service';
import { AdminCustomerDetail } from '../../../core/api/admin.models';

const mockDetail: AdminCustomerDetail = {
  id: 42,
  fullName: 'Vikram Patel',
  email: 'v***@example.com',
  phone: '******8899',
  dateOfBirth: '1985-05-20',
  address: '45 MG Road, Bangalore',
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-02-01T00:00:00Z',
  accounts: [
    { id: 101, accountNumber: '100000000016', kind: 'CUSTOMER', type: 'SAVINGS', status: 'ACTIVE', currency: 'INR', balance: 75000, createdAt: '2026-01-02T00:00:00Z' },
    { id: 102, accountNumber: '100000000024', kind: 'CUSTOMER', type: 'CURRENT', status: 'FROZEN', currency: 'INR', balance: 12000, createdAt: '2026-01-05T00:00:00Z' },
  ],
};

describe('AdminCustomerDetailComponent', () => {
  let fixture: ComponentFixture<AdminCustomerDetailComponent>;
  let component: AdminCustomerDetailComponent;
  let mockAdminService: {
    getCustomerById: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockAdminService = {
      getCustomerById: vi.fn(() => of(mockDetail)),
    };

    await TestBed.configureTestingModule({
      imports: [AdminCustomerDetailComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: {
                get: (k: string) => (k === 'id' ? '42' : null),
              },
            },
          },
        },
      ],
    })
      .overrideProvider(AdminService, { useValue: mockAdminService })
      .compileComponents();

    fixture = TestBed.createComponent(AdminCustomerDetailComponent);
    component = fixture.componentInstance;
  });

  it('loads customer details using route id on init', () => {
    fixture.detectChanges();
    expect(mockAdminService.getCustomerById).toHaveBeenCalledWith(42);
    expect(component.customer()).toEqual(mockDetail);
    expect(component.loading()).toBe(false);
  });

  it('renders customer profile information and masked fields', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Vikram Patel');
    expect(el.textContent).toContain('v***@example.com');
    expect(el.textContent).toContain('******8899');
    expect(el.textContent).toContain('45 MG Road, Bangalore');
  });

  it('renders customer accounts table with status chips and balances', () => {
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('100000000016');
    expect(el.textContent).toContain('100000000024');
    expect(el.textContent).toContain('SAVINGS');
    expect(el.textContent).toContain('CURRENT');
  });

  it('renders error state when customer is not found', () => {
    mockAdminService.getCustomerById.mockReturnValue(
      throwError(() => ({ error: { message: 'Customer not found: 42' } }))
    );
    fixture.detectChanges();
    expect(component.error()).toBe('Customer not found: 42');
  });
});
