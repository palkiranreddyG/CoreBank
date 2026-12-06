import {
  Component,
  ChangeDetectionStrategy,
  signal,
  inject,
  ElementRef,
} from '@angular/core';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AuthService, ApiError } from '../../core';

@Component({
  selector: 'app-login',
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
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly el = inject(ElementRef);

  readonly hidePassword = signal(true);
  readonly isSubmitting = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

  togglePasswordVisibility(): void {
    this.hidePassword.update(v => !v);
  }

  onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.focusFirstInvalid();
      return;
    }

    this.errorMessage.set(null);
    this.isSubmitting.set(true);

    const { email, password } = this.form.getRawValue();

    this.auth.login({ email, password }).subscribe({
      next: res => {
        this.isSubmitting.set(false);
        const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
        if (returnUrl && !returnUrl.startsWith('/login') && !returnUrl.startsWith('/register')) {
          this.router.navigateByUrl(returnUrl);
        } else if (res.user.roles.includes('ADMIN')) {
          this.router.navigate(['/admin/dashboard']);
        } else if (res.user.roles.includes('TELLER')) {
          this.router.navigate(['/admin/kyc']);
        } else {
          this.router.navigate(['/app/dashboard']);
        }
      },
      error: (err: ApiError | Error) => {
        this.isSubmitting.set(false);
        const status = (err as ApiError).status;
        if (status === 429) {
          this.errorMessage.set(
            'Too many failed attempts. Please wait a moment before trying again.'
          );
        } else if (status === 401 || status === 400) {
          this.errorMessage.set('Invalid email or password. Please try again.');
        } else {
          this.errorMessage.set(
            (err as ApiError).message || 'Unable to sign in. Please verify your connection.'
          );
        }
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
