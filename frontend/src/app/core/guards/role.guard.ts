import { CanActivateFn } from '@angular/router';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';

/** Factory guard: requires the authenticated user to have the given role. */
export const roleGuard =
  (role: string): CanActivateFn =>
  () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    if (auth.currentUser()?.roles?.includes(role)) return true;
    return router.createUrlTree(['/forbidden']);
  };
