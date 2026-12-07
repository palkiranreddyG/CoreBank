import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink, MatButtonModule],
  template: `
    <div class="not-found">
      <div class="not-found__content">
        <span class="not-found__code" aria-hidden="true">404</span>
        <h1 class="not-found__title">Page not found</h1>
        <p class="not-found__description">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <a mat-flat-button color="primary" routerLink="/app/dashboard">
          Back to Dashboard
        </a>
      </div>
    </div>
  `,
  styles: [`
    .not-found {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: transparent;
      padding: var(--cb-space-xl);
      text-align: center;
    }
    .not-found__content {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--cb-space-md);
      max-width: 420px;
      background: var(--cb-surface);
      border: 1px solid var(--cb-border);
      border-radius: var(--cb-radius-lg);
      padding: var(--cb-space-xxl);
      box-shadow: var(--cb-shadow-2);
    }
    .not-found__code {
      font-family: var(--cb-font-display);
      font-size: 72px;
      font-weight: 500;
      line-height: 1;
      color: var(--cb-primary);
      letter-spacing: -2px;
      display: block;
    }
    .not-found__title {
      font-size: 28px;
      font-weight: 480;
      color: var(--cb-ink);
    }
    .not-found__description {
      font-size: 16px;
      line-height: 1.5;
      color: var(--cb-ink-secondary);
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFoundComponent {}

