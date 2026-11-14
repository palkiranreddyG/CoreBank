import { Component, ChangeDetectionStrategy, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';

/**
 * ErrorStateComponent — displays an error message with a retry button.
 * Emits (retry) when the user clicks retry.
 */
@Component({
  selector: 'app-error-state',
  standalone: true,
  imports: [MatIconModule, MatButtonModule],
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
        <button mat-flat-button color="primary" class="error-state__action" (click)="retry.emit()">
          <mat-icon>refresh</mat-icon>
          Try again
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
      padding: var(--cb-space-huge);
      background: var(--cb-surface);
      border-radius: var(--cb-radius-md);
      border: 1px solid var(--cb-error-bg);
      min-height: 200px;
    }

    .error-state__icon {
      width: 56px;
      height: 56px;
      border-radius: var(--cb-radius-full);
      background: var(--cb-error-bg);
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: var(--cb-space-md);

      mat-icon {
        font-size: 24px;
        width: 24px;
        height: 24px;
        color: var(--cb-error);
      }
    }

    .error-state__title {
      font-size: 18px;
      font-weight: 480;
      color: var(--cb-ink);
      margin-bottom: var(--cb-space-xs);
    }

    .error-state__message {
      font-size: 14px;
      line-height: 1.5;
      color: var(--cb-ink-secondary);
      max-width: 400px;
      margin-bottom: var(--cb-space-lg);
    }

    .error-state__action mat-icon {
      margin-right: 4px;
      font-size: 16px;
      width: 16px;
      height: 16px;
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

