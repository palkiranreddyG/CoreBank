import { Component, ChangeDetectionStrategy, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/**
 * EmptyStateComponent — warm editorial empty state without generic dashed placeholders.
 */
@Component({
  selector: 'app-empty-state',
  standalone: true,
  imports: [MatIconModule],
  template: `
    <div class="empty-state" role="status" [attr.aria-label]="title()">
      <div class="empty-state__icon" aria-hidden="true">
        <mat-icon>{{ icon() }}</mat-icon>
      </div>
      <h2 class="empty-state__title">{{ title() }}</h2>
      @if (description()) {
        <p class="empty-state__description">{{ description() }}</p>
      }
      @if (actionLabel()) {
        <button type="button" class="cb-btn cb-btn--primary empty-state__action" (click)="onAction()">
          {{ actionLabel() }}
        </button>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }

    .empty-state {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: var(--cb-space-xxl) var(--cb-space-xl);
      background: var(--cb-surface);
      border-radius: var(--cb-radius-md);
      border: 1px solid var(--cb-border);
      box-shadow: var(--cb-shadow-1);
      min-height: 220px;
    }

    .empty-state__icon {
      width: 48px;
      height: 48px;
      border-radius: var(--cb-radius-sm);
      background: var(--cb-surface-subtle);
      border: 1px solid var(--cb-border);
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: var(--cb-space-md);

      mat-icon {
        font-size: 22px;
        width: 22px;
        height: 22px;
        color: var(--cb-primary);
      }
    }

    .empty-state__title {
      font-family: var(--cb-font-display);
      font-size: 20px;
      font-weight: 500;
      color: var(--cb-ink);
      margin-bottom: 6px;
    }

    .empty-state__description {
      font-size: 14px;
      line-height: 1.5;
      color: var(--cb-ink-secondary);
      max-width: 400px;
      margin-bottom: var(--cb-space-lg);
    }

    .empty-state__action { margin-top: 4px; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmptyStateComponent {
  readonly title = input.required<string>();
  readonly description = input<string>('');
  readonly icon = input<string>('inbox');
  readonly actionLabel = input<string>('');
  readonly action = output<void>();

  onAction(): void {
    this.action.emit();
  }
}
