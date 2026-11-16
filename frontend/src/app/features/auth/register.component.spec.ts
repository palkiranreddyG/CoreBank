import { describe, it, expect, beforeEach } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of, throwError } from 'rxjs';
import { RegisterComponent } from './register.component';
import { AuthService, NotificationService } from '../../core';

describe('RegisterComponent', () => {
  let component: RegisterComponent;
  let fixture: ComponentFixture<RegisterComponent>;
  let authService: AuthService;
  let router: Router;
  let notificationService: NotificationService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: NotificationService,
          useValue: {
            success: () => {},
            error: () => {},
            info: () => {},
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(RegisterComponent);
    component = fixture.componentInstance;
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    notificationService = TestBed.inject(NotificationService);
    fixture.detectChanges();
  });

  it('initializes with invalid form', () => {
    expect(component).toBeTruthy();
    expect(component.form.valid).toBe(false);
  });

  it('validates 18+ age restriction on dateOfBirth', () => {
    const dobControl = component.form.controls.dateOfBirth;

    // 10 years old -> underage
    const under18 = new Date();
    under18.setFullYear(under18.getFullYear() - 10);
    dobControl.setValue(under18.toISOString().split('T')[0]);
    expect(dobControl.hasError('underage')).toBe(true);

    // 25 years old -> valid
    const adult = new Date();
    adult.setFullYear(adult.getFullYear() - 25);
    dobControl.setValue(adult.toISOString().split('T')[0]);
    expect(dobControl.hasError('underage')).toBe(false);
  });

  it('updates live password checklist as user types', () => {
    const pwdControl = component.form.controls.password;

    pwdControl.setValue('short');
    expect(component.hasMinLength()).toBe(false);
    expect(component.hasUppercase()).toBe(false);
    expect(component.hasLowercase()).toBe(true);
    expect(component.hasDigit()).toBe(false);

    pwdControl.setValue('StrongPassword1');
    expect(component.hasMinLength()).toBe(true);
    expect(component.hasUppercase()).toBe(true);
    expect(component.hasLowercase()).toBe(true);
    expect(component.hasDigit()).toBe(true);
  });

  it('validates password and confirmPassword match', () => {
    component.form.controls.password.setValue('StrongPassword1');
    component.form.controls.confirmPassword.setValue('MismatchPassword2');

    expect(component.form.controls.confirmPassword.hasError('passwordMismatch')).toBe(true);

    component.form.controls.confirmPassword.setValue('StrongPassword1');
    expect(component.form.controls.confirmPassword.hasError('passwordMismatch')).toBe(false);
  });

  it('handles 409 conflict email already exists error', () => {
    authService.register = (() =>
      throwError(() => ({
        status: 409,
        code: 'CONFLICT',
        message: 'Email already exists',
        fieldErrors: [{ field: 'email', message: 'Email in use' }],
      }))) as any;

    component.form.setValue({
      fullName: 'Alice Smith',
      email: 'alice@corebank.local',
      phone: '+91 98765 43210',
      dateOfBirth: '1995-05-15',
      address: '123 Marine Drive',
      password: 'StrongPassword1',
      confirmPassword: 'StrongPassword1',
    });

    component.onSubmit();
    expect(component.errorMessage()).toContain('already exists');
    expect(component.form.controls.email.hasError('serverError')).toBe(true);
  });
});
