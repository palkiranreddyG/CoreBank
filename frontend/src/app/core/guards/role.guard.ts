import { CanActivateFn } from '@angular/router';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';

/** Factory guard: requires the authenticated user to have one of the given roles. */
export const roleGuard =
  (roles: string | readonly string[]): CanActivateFn =>
  () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const allowed = Array.isArray(roles) ? roles : [roles];
    const userRoles = auth.currentUser()?.roles ?? [];
    if (allowed.some(r => userRoles.includes(r))) return true;
    return router.createUrlTree(['/forbidden']);
  };
