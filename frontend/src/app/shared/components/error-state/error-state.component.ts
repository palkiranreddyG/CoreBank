import { Component, ChangeDetectionStrategy, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/**
 * ErrorStateComponent — accessible error alert with retry action.
 */
@Component({
  selector: 'app-error-state',
  standalone: true,
  imports: [MatIconModule],
  template: `
    <div class="error-state" role="alert" aria-live="assertive">
      <div class="error-state__icon" aria-hidden="true">
        <mat-icon>error_outline</mat-icon>
      </div>
      <h2 class="error-state__title">{{ title() }}</h2>
      @if (message()) {
        <p class="error-state__message">{{ message() }}</p>
      }
      @if (showRetry()) {
        <button type="button" class="cb-btn cb-btn--primary error-state__action" (click)="retry.emit()">
          <mat-icon aria-hidden="true">refresh</mat-icon>
          <span>Try again</span>
        </button>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }

    .error-state {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: var(--cb-space-xxl) var(--cb-space-xl);
      background: var(--cb-surface);
      border-radius: var(--cb-radius-md);
      border: 1px solid rgba(180, 35, 24, 0.24);
      box-shadow: var(--cb-shadow-1);
      min-height: 200px;
    }

    .error-state__icon {
      width: 48px;
      height: 48px;
      border-radius: var(--cb-radius-sm);
      background: var(--cb-error-bg);
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: var(--cb-space-md);

      mat-icon {
        font-size: 22px;
        width: 22px;
        height: 22px;
        color: var(--cb-error);
      }
    }

    .error-state__title {
      font-family: var(--cb-font-display);
      font-size: 20px;
      font-weight: 500;
      color: var(--cb-ink);
      margin-bottom: 6px;
    }

    .error-state__message {
      font-size: 14px;
      line-height: 1.5;
      color: var(--cb-ink-secondary);
      max-width: 420px;
      margin-bottom: var(--cb-space-lg);
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ErrorStateComponent {
  readonly title = input<string>('Something went wrong');
  readonly message = input<string>('');
  readonly showRetry = input<boolean>(true);
  readonly retry = output<void>();
}
