import { AuthService } from './auth/auth.service';

/**
 * APP_INITIALIZER factory that attempts silent session restoration on app boot.
 * If the user has a valid HttpOnly refresh cookie, the access token and user info
 * are restored before any route guards execute.
 */
export function initAuth(authService: AuthService) {
  return (): Promise<void> =>
    new Promise(resolve => {
      authService.refresh().subscribe({
        next: () => resolve(),
        error: () => {
          authService.clearSession();
          resolve();
        },
      });
    });
}
