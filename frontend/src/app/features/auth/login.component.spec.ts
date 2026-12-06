import { describe, it, expect, beforeEach } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of, throwError } from 'rxjs';
import { LoginComponent } from './login.component';
import { AuthService } from '../../core';

describe('LoginComponent', () => {
  let component: LoginComponent;
  let fixture: ComponentFixture<LoginComponent>;
  let authService: AuthService;
  let router: Router;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    fixture.detectChanges();
  });

  it('creates the login component without Verify email OTP link', () => {
    expect(component).toBeTruthy();
    expect(component.form.valid).toBe(false);
    expect(component.form.value.email).toBe('');
    expect(component.form.value.password).toBe('');
    expect(fixture.nativeElement.textContent).not.toContain('Enter OTP code');
  });

  it('validates email format', () => {
    const emailControl = component.form.controls.email;
    emailControl.setValue('invalid-email');
    expect(emailControl.hasError('email')).toBe(true);

    emailControl.setValue('user@example.com');
    expect(emailControl.hasError('email')).toBe(false);
  });

  it('validates password minimum length of 8', () => {
    const passwordControl = component.form.controls.password;
    passwordControl.setValue('short');
    expect(passwordControl.hasError('minlength')).toBe(true);

    passwordControl.setValue('validPassword123');
    expect(passwordControl.hasError('minlength')).toBe(false);
  });

  it('toggles password visibility when requested', () => {
    expect(component.hidePassword()).toBe(true);
    component.togglePasswordVisibility();
    expect(component.hidePassword()).toBe(false);
    component.togglePasswordVisibility();
    expect(component.hidePassword()).toBe(true);
  });

  it('does not submit when form is invalid', () => {
    // vi.spyOn(authService, 'login')
    let called = false;
    authService.login = (() => {
      called = true;
      return of({} as any);
    }) as any;

    component.onSubmit();
    expect(called).toBe(false);
  });

  it('displays friendly error message on 401 invalid credentials', () => {
    authService.login = (() =>
      throwError(() => ({
        status: 401,
        code: 'UNAUTHORIZED',
        message: 'Bad credentials',
      }))) as any;

    component.form.setValue({
      email: 'test@example.com',
      password: 'validPassword123',
    });

    component.onSubmit();
    expect(component.errorMessage()).toBe('Invalid email or password. Please try again.');
  });

  it('displays lockout message on 429 rate limit error', () => {
    authService.login = (() =>
      throwError(() => ({
        status: 429,
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many attempts',
      }))) as any;

    component.form.setValue({
      email: 'test@example.com',
      password: 'validPassword123',
    });

    component.onSubmit();
    expect(component.errorMessage()).toContain('Too many failed attempts');
  });
});
