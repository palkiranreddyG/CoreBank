import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../core';

@Component({
  selector: 'app-forbidden',
  standalone: true,
  imports: [RouterLink, MatButtonModule, MatIconModule],
  template: `
    <div class="forbidden-page">
      <div class="forbidden-card">
        <div class="forbidden-card__icon-wrapper">
          <mat-icon class="forbidden-card__icon">lock</mat-icon>
        </div>
        <div class="forbidden-card__code">403 — Access Denied</div>
        <h1 class="forbidden-card__title">Restricted Area</h1>
        <p class="forbidden-card__desc">
          You do not have administrative privileges to access this console.
          If you believe this is in error, contact your system administrator.
        </p>
        <div class="forbidden-card__actions">
          <a mat-flat-button color="primary" [routerLink]="homeUrl">
            Return to Dashboard
          </a>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .forbidden-page {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--cb-canvas);
      padding: var(--cb-space-xl);
    }
    .forbidden-card {
      background: var(--cb-surface);
      border-radius: var(--cb-radius-md);
      padding: var(--cb-space-xxl);
      border: 1px solid var(--cb-border);
      box-shadow: var(--cb-shadow-1);
      width: 100%;
      max-width: 480px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--cb-space-md);
    }
    .forbidden-card__icon-wrapper {
      width: 56px;
      height: 56px;
      border-radius: var(--cb-radius-full);
      background: #fdf2f2;
      color: #991b1b;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: var(--cb-space-xs);
    }
    .forbidden-card__icon {
      font-size: 28px;
      width: 28px;
      height: 28px;
    }
    .forbidden-card__code {
      font-size: 13px;
      font-weight: 500;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--cb-ink-secondary);
    }
    .forbidden-card__title {
      font-size: 24px;
      font-weight: 600;
      color: var(--cb-ink);
      margin: 0;
    }
    .forbidden-card__desc {
      font-size: 14px;
      line-height: 1.5;
      color: var(--cb-ink-secondary);
      margin: 0;
    }
    .forbidden-card__actions {
      margin-top: var(--cb-space-md);
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForbiddenComponent {
  private readonly auth = inject(AuthService);

  get homeUrl(): string {
    return this.auth.isAdmin() ? '/admin/dashboard' : '/app/dashboard';
  }
}
