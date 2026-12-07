import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink, MatButtonModule],
  template: `
    <div class="not-found cb-page-enter">
      <div class="not-found__content cb-card">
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
      max-width: 440px;
      width: 100%;
      border-radius: var(--cb-radius-lg);
      padding: var(--cb-space-xxl);
      box-shadow: var(--cb-shadow-2);
    }
    .not-found__code {
      font-family: var(--cb-font-display);
      font-size: 72px;
      font-weight: 500;
      line-height: 1;
      color: var(--cb-deep-navy);
      letter-spacing: -0.03em;
      font-variant-numeric: tabular-nums;
      display: block;
    }
    .not-found__title {
      font-family: var(--cb-font-display);
      font-size: 34px;
      font-weight: 500;
      letter-spacing: -0.02em;
      color: var(--cb-ink);
      margin: 0;
    }
    .not-found__description {
      font-size: 15px;
      line-height: 1.55;
      color: var(--cb-ink-muted);
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFoundComponent {}

