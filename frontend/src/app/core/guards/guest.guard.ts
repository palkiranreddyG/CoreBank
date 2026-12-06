import { CanActivateFn } from '@angular/router';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';

/** Allows only unauthenticated users. Redirects authenticated users to their shell. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isAuthenticated()) return true;
  const dest = auth.isAdmin()
    ? '/admin/dashboard'
    : auth.isTeller()
      ? '/admin/kyc'
      : '/app/dashboard';
  return router.createUrlTree([dest]);
};
