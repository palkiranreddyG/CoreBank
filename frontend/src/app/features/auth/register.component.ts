import {
  Component,
  ChangeDetectionStrategy,
  signal,
  computed,
  inject,
  ElementRef,
} from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AuthService, NotificationService, ApiError } from '../../core';

/** Custom validator: Must be at least 18 years old */
export function minAgeValidator(minYears: number): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (!control.value) return null;
    const dob = new Date(control.value);
    if (isNaN(dob.getTime())) return { invalidDate: true };

    const today = new Date();
    let age = today.getFullYear() - dob.getFullYear();
    const monthDiff = today.getMonth() - dob.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
      age--;
    }

    return age >= minYears ? null : { underage: { requiredAge: minYears, actualAge: age } };
  };
}

/** Custom validator: Confirm password matches */
export function matchValuesValidator(matchTo: string): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const parent = control.parent;
    if (!parent) return null;
    const matchControl = parent.get(matchTo);
    if (!matchControl) return null;
    return control.value === matchControl.value ? null : { passwordMismatch: true };
  };
}

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './register.component.html',
  styleUrl: './register.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterComponent {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly notification = inject(NotificationService);
  private readonly el = inject(ElementRef);

  readonly hidePassword = signal(true);
  readonly hideConfirm = signal(true);
  readonly isSubmitting = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly form = this.fb.group({
    fullName: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    phone: [
      '',
      [Validators.required, Validators.pattern(/^[0-9+\-\s()]{7,20}$/)],
    ],
    dateOfBirth: ['', [Validators.required, minAgeValidator(18)]],
    address: [''],
    password: [
      '',
      [
        Validators.required,
        Validators.minLength(10),
        Validators.pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/),
      ],
    ],
    confirmPassword: ['', [Validators.required, matchValuesValidator('password')]],
  });

  // Password checklist state signals
  readonly passwordValue = signal('');

  constructor() {
    this.form.controls.password.valueChanges.subscribe(v => {
      this.passwordValue.set(v || '');
      this.form.controls.confirmPassword.updateValueAndValidity({ emitEvent: false });
    });
  }

  readonly hasMinLength = computed(() => this.passwordValue().length >= 10);
  readonly hasUppercase = computed(() => /[A-Z]/.test(this.passwordValue()));
  readonly hasLowercase = computed(() => /[a-z]/.test(this.passwordValue()));
  readonly hasDigit = computed(() => /\d/.test(this.passwordValue()));

  togglePasswordVisibility(): void {
    this.hidePassword.update(v => !v);
  }

  toggleConfirmVisibility(): void {
    this.hideConfirm.update(v => !v);
  }

  onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.focusFirstInvalid();
      return;
    }

    this.errorMessage.set(null);
    this.isSubmitting.set(true);

    const val = this.form.getRawValue();

    this.auth
      .register({
        email: val.email,
        password: val.password,
        fullName: val.fullName,
        phone: val.phone,
        dateOfBirth: val.dateOfBirth,
        address: val.address || undefined,
      })
      .subscribe({
        next: () => {
          this.isSubmitting.set(false);
          this.notification.success('Account created successfully. Please sign in.');
          this.router.navigate(['/login']);
        },
        error: (err: ApiError | Error) => {
          this.isSubmitting.set(false);
          const apiErr = err as ApiError;

          // Map backend field errors to form controls
          if (apiErr.fieldErrors && apiErr.fieldErrors.length > 0) {
            for (const fe of apiErr.fieldErrors) {
              const control = this.form.get(fe.field);
              if (control) {
                control.setErrors({ serverError: fe.message });
              }
            }
          }

          if (apiErr.status === 409) {
            this.errorMessage.set(
              'An account with this email address already exists. Please sign in or use another email.'
            );
            this.form.controls.email.setErrors({ serverError: 'Email already registered' });
          } else {
            this.errorMessage.set(
              apiErr.message || 'Registration failed. Please check your information.'
            );
          }
          this.focusFirstInvalid();
        },
      });
  }

  private focusFirstInvalid(): void {
    const invalidControl: HTMLElement | null =
      this.el.nativeElement.querySelector('.ng-invalid[formControlName]');
    if (invalidControl) {
      invalidControl.focus();
    }
  }
}
