import { Component, ChangeDetectionStrategy, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';

/**
 * EmptyStateComponent — displayed when a list or section has no data.
 */
@Component({
  selector: 'app-empty-state',
  standalone: true,
  imports: [MatIconModule, MatButtonModule],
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
        <button mat-flat-button color="primary" class="empty-state__action" (click)="onAction()">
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
      padding: var(--cb-space-huge);
      background: var(--cb-surface);
      border-radius: var(--cb-radius-md);
      border: 1px dashed var(--cb-border);
      min-height: 240px;
    }

    .empty-state__icon {
      width: 56px;
      height: 56px;
      border-radius: var(--cb-radius-full);
      background: var(--cb-lavender);
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: var(--cb-space-md);

      mat-icon {
        font-size: 24px;
        width: 24px;
        height: 24px;
        color: var(--cb-primary);
      }
    }

    .empty-state__title {
      font-size: 18px;
      font-weight: 480;
      color: var(--cb-ink);
      margin-bottom: var(--cb-space-xs);
    }

    .empty-state__description {
      font-size: 14px;
      font-weight: 400;
      line-height: 1.5;
      color: var(--cb-ink-secondary);
      max-width: 360px;
      margin-bottom: var(--cb-space-lg);
    }

    .empty-state__action {
      margin-top: var(--cb-space-xs);
    }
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

