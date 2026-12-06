import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { provideRouter } from '@angular/router';
import { CustomerProfileComponent } from './profile.component';
import { CustomersService } from '../../../core/api/customers.service';
import { AuthService } from '../../../core/auth/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { CustomerProfile } from '../../../core/api/customer.models';

const mockProfile: CustomerProfile = {
  id: 1,
  userId: 10,
  fullName: 'Alice Demo',
  phone: '+919876543210',
  address: '123 MG Road, Bangalore',
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

describe('CustomerProfileComponent', () => {
  let fixture: ComponentFixture<CustomerProfileComponent>;
  let component: CustomerProfileComponent;
  let mockCustomersService: {
    profile: ReturnType<typeof vi.fn>;
    loading: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
    getProfile: ReturnType<typeof vi.fn>;
    updateProfile: ReturnType<typeof vi.fn>;
    setProfile: ReturnType<typeof vi.fn>;
  };
  let mockNotificationService: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    mockCustomersService = {
      profile: vi.fn(() => mockProfile),
      loading: vi.fn(() => false),
      error: vi.fn(() => null),
      getProfile: vi.fn(() => of(mockProfile)),
      updateProfile: vi.fn(() => of(mockProfile)),
      setProfile: vi.fn(),
    };
    mockNotificationService = { success: vi.fn(), error: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [CustomerProfileComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { currentUser: () => ({ id: 10, email: 'alice@demo.corebank.local', roles: ['CUSTOMER'] }) },
        },
      ],
    })
      .overrideProvider(CustomersService, { useValue: mockCustomersService })
      .overrideProvider(NotificationService, { useValue: mockNotificationService })
      .compileComponents();

    fixture = TestBed.createComponent(CustomerProfileComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('loads profile on init and patches form', () => {
    expect(mockCustomersService.getProfile).toHaveBeenCalled();
    expect(component.form.controls.fullName.value).toBe('Alice Demo');
    expect(component.form.controls.phone.value).toBe('+919876543210');
    expect(component.form.controls.address.value).toBe('123 MG Road, Bangalore');
  });

  it('validates fullName required', () => {
    component.form.controls.fullName.setValue('');
    component.form.controls.fullName.markAsTouched();
    expect(component.form.controls.fullName.invalid).toBe(true);
    expect(component.form.controls.fullName.hasError('required')).toBe(true);
  });

  it('validates fullName maxLength 120', () => {
    component.form.controls.fullName.setValue('A'.repeat(121));
    expect(component.form.controls.fullName.hasError('maxlength')).toBe(true);
  });

  it('validates phone required', () => {
    component.form.controls.phone.setValue('');
    component.form.controls.phone.markAsTouched();
    expect(component.form.controls.phone.hasError('required')).toBe(true);
  });

  it('validates phone minLength 7', () => {
    component.form.controls.phone.setValue('123');
    expect(component.form.controls.phone.hasError('minlength')).toBe(true);
  });

  it('validates address maxLength 300', () => {
    component.form.controls.address.setValue('A'.repeat(301));
    expect(component.form.controls.address.hasError('maxlength')).toBe(true);
  });

  it('calls updateProfile and shows success toast on save', () => {
    mockCustomersService.updateProfile.mockReturnValue(of({ ...mockProfile, fullName: 'Alice Updated' }));
    component.form.controls.fullName.setValue('Alice Updated');
    component.form.markAsDirty();
    component.saveProfile();
    expect(mockCustomersService.updateProfile).toHaveBeenCalledWith(expect.objectContaining({ fullName: 'Alice Updated' }));
    expect(mockNotificationService.success).toHaveBeenCalled();
  });

  it('maps 409 error to phoneConflict field error', () => {
    mockCustomersService.updateProfile.mockReturnValue(
      throwError(() => ({ status: 409, error: { message: 'A customer with this phone number already exists.' } }))
    );
    component.form.controls.fullName.setValue('Alice Demo');
    component.form.markAsDirty();
    component.saveProfile();
    expect(component.form.controls.phone.hasError('phoneConflict')).toBe(true);
    expect(component.saveError()).toContain('phone number');
  });

  it('does not show success toast before backend success', () => {
    mockCustomersService.updateProfile.mockReturnValue(throwError(() => ({ status: 500, message: 'Server error' })));
    component.form.controls.fullName.setValue('Alice Demo');
    component.form.markAsDirty();
    component.saveProfile();
    expect(mockNotificationService.success).not.toHaveBeenCalled();
  });

  it('resets form to original profile values on cancel', () => {
    component.form.controls.fullName.setValue('Changed Name');
    component.resetForm();
    expect(component.form.controls.fullName.value).toBe('Alice Demo');
    expect(component.form.pristine).toBe(true);
  });
});
