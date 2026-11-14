import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [RouterLink, MatButtonModule, MatIconModule],
  template: `
    <div class="auth-page">
      <div class="auth-card">
        <div class="auth-card__brand">
          <span class="auth-card__dot" aria-hidden="true"></span>
          <span class="auth-card__name">CoreBank</span>
        </div>
        <h1 class="auth-card__title">Sign in</h1>
        <p class="auth-card__subtitle">Authentication forms coming in M8b</p>
        <a mat-flat-button color="primary" routerLink="/app/dashboard">
          Continue to Dashboard
        </a>
      </div>
    </div>
  `,
  styles: [`
    .auth-page {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--cb-canvas);
      padding: var(--cb-space-xl);
    }
    .auth-card {
      background: var(--cb-surface);
      border-radius: var(--cb-radius-md);
      padding: var(--cb-space-xxl);
      border: 1px solid var(--cb-border);
      box-shadow: var(--cb-shadow-1);
      width: 100%;
      max-width: 400px;
      display: flex;
      flex-direction: column;
      gap: var(--cb-space-md);
    }
    .auth-card__brand {
      display: flex;
      align-items: center;
      gap: var(--cb-space-sm);
      margin-bottom: var(--cb-space-sm);
    }
    .auth-card__dot {
      width: 10px;
      height: 10px;
      border-radius: var(--cb-radius-full);
      background: var(--cb-primary);
    }
    .auth-card__name {
      font-size: 18px;
      font-weight: 480;
      color: var(--cb-ink);
    }
    .auth-card__title {
      font-size: 28px;
      font-weight: 480;
      color: var(--cb-ink);
    }
    .auth-card__subtitle {
      font-size: 14px;
      color: var(--cb-ink-secondary);
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent {}

