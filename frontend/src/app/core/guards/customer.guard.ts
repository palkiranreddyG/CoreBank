import { CanActivateFn } from '@angular/router';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';

/**
 * Ensures customers access /app. If an admin navigates to /app,
 * redirects them to /admin/dashboard.
 */
export const customerGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.isAdmin()) {
    return router.createUrlTree(['/admin/dashboard']);
  }
  return true;
};
