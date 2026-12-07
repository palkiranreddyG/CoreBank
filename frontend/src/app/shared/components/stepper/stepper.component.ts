import { Component, ChangeDetectionStrategy, input, computed } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

export interface StepItem {
  id: string;
  label: string;
  hint?: string;
}

/**
 * StepperComponent — accessible responsive horizontal stepper for multi-step flows.
 */
@Component({
  selector: 'app-stepper',
  standalone: true,
  imports: [MatIconModule],
  template: `
    <nav class="cb-stepper" aria-label="Progress">
      <!-- Compact mobile summary (< 640px) -->
      <div class="cb-stepper__mobile" aria-live="polite">
        <div class="cb-stepper__mobile-top">
          <span class="cb-eyebrow">Step {{ activeIndex() + 1 }} of {{ steps().length }}</span>
          <span class="cb-stepper__mobile-label">{{ currentStep().label }}</span>
        </div>
        <div class="cb-stepper__bar" role="progressbar"
             [attr.aria-valuenow]="activeIndex() + 1"
             [attr.aria-valuemin]="1"
             [attr.aria-valuemax]="steps().length">
          <div class="cb-stepper__bar-fill" [style.width.%]="progressPercent()"></div>
        </div>
      </div>

      <!-- Desktop / Tablet horizontal track -->
      <ol class="cb-stepper__list">
        @for (step of steps(); track step.id; let i = $index) {
          <li
            class="cb-stepper__item"
            [class.cb-stepper__item--done]="i < activeIndex()"
            [class.cb-stepper__item--active]="i === activeIndex()"
            [attr.aria-current]="i === activeIndex() ? 'step' : null">
            <span class="cb-stepper__node" aria-hidden="true">
              @if (i < activeIndex()) {
                <mat-icon>check</mat-icon>
              } @else {
                <span>{{ i + 1 }}</span>
              }
            </span>
            <span class="cb-stepper__text">
              <span class="cb-stepper__label">{{ step.label }}</span>
              @if (step.hint) {
                <span class="cb-stepper__hint">{{ step.hint }}</span>
              }
            </span>
          </li>
        }
      </ol>
    </nav>
  `,
  styles: [`
    :host { display: block; }

    .cb-stepper__mobile {
      display: none;
      margin-bottom: var(--cb-space-md);
    }

    .cb-stepper__mobile-top {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      margin-bottom: 6px;
    }

    .cb-stepper__mobile-label {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--cb-ink);
    }

    .cb-stepper__bar {
      height: 4px;
      background: var(--cb-surface-subtle);
      border-radius: var(--cb-radius-full);
      overflow: hidden;
    }

    .cb-stepper__bar-fill {
      height: 100%;
      background: var(--cb-primary);
      transition: width var(--cb-transition-med);
    }

    .cb-stepper__list {
      list-style: none;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
      gap: var(--cb-space-xs);
      padding: 12px 16px;
      background: var(--cb-glass-subtle-surface);
      -webkit-backdrop-filter: var(--cb-glass-subtle-filter);
      backdrop-filter: var(--cb-glass-subtle-filter);
      border: var(--cb-glass-subtle-border);
      box-shadow: var(--cb-glass-subtle-highlight), var(--cb-shadow-1);
      border-radius: var(--cb-radius-md);
    }

    .cb-stepper__item {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .cb-stepper__node {
      width: 28px;
      height: 28px;
      border-radius: var(--cb-radius-full);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 12.5px;
      font-weight: 600;
      flex-shrink: 0;
      border: 1px solid var(--cb-border-strong);
      background: var(--cb-warm-paper);
      color: var(--cb-ink-muted);
      transition: background-color var(--cb-transition), color var(--cb-transition), border-color var(--cb-transition);

      mat-icon { font-size: 16px; width: 16px; height: 16px; }
    }

    .cb-stepper__item--active .cb-stepper__node {
      background: var(--cb-primary);
      border-color: var(--cb-primary);
      color: var(--cb-on-primary);
    }

    .cb-stepper__item--done .cb-stepper__node {
      background: var(--cb-success-bg);
      border-color: var(--cb-success);
      color: var(--cb-success);
    }

    .cb-stepper__text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .cb-stepper__label {
      font-size: 13px;
      font-weight: 500;
      color: var(--cb-ink-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .cb-stepper__item--active .cb-stepper__label,
    .cb-stepper__item--done .cb-stepper__label {
      color: var(--cb-ink);
      font-weight: 600;
    }

    .cb-stepper__hint {
      font-size: 11px;
      color: var(--cb-ink-muted);
    }

    @media (max-width: 640px) {
      .cb-stepper__list { display: none; }
      .cb-stepper__mobile { display: block; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StepperComponent {
  readonly steps = input.required<StepItem[]>();
  readonly activeIndex = input<number>(0);

  readonly currentStep = computed(() => this.steps()[this.activeIndex()]);
  readonly progressPercent = computed(() => {
    const total = this.steps().length;
    if (total <= 0) return 0;
    return Math.min(100, Math.round(((this.activeIndex() + 1) / total) * 100));
  });
}
