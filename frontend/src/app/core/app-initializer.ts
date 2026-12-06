import { AuthService } from './auth/auth.service';

/**
 * APP_INITIALIZER factory that attempts silent session restoration on app boot.
 * Skips refresh on explicit guest routes (/login, /register, /verify-email)
 * so unauthenticated visitors do not emit spurious 401 console errors.
 */
export function initAuth(authService: AuthService) {
  return (): Promise<void> => {
    if (typeof window !== 'undefined') {
      const p = window.location.pathname;
      if (p.startsWith('/login') || p.startsWith('/register') || p.startsWith('/verify-email')) {
        return Promise.resolve();
      }
    }
    return new Promise(resolve => {
      authService.refresh().subscribe({
        next: () => resolve(),
        error: () => {
          authService.clearSession();
          resolve();
        },
      });
    });
  };
}
