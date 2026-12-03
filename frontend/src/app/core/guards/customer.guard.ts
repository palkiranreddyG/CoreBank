import { CanActivateFn } from '@angular/router';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';

/**
 * Ensures only customer accounts access /app.
 * Admin and teller users are redirected away from customer portal routes.
 */
export const customerGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.isAdmin()) {
    return router.createUrlTree(['/admin/dashboard']);
  }
  if (auth.isTeller()) {
    return router.createUrlTree(['/forbidden']);
  }
  return true;
};
