import { Component, ChangeDetectionStrategy, input } from '@angular/core';

/**
 * PageHeaderComponent — editorial page title + optional subtitle and right-aligned actions slot.
 */
@Component({
  selector: 'app-page-header',
  standalone: true,
  template: `
    <header class="page-header">
      <div class="page-header__row">
        <div class="page-header__main">
          @if (eyebrow()) {
            <p class="page-header__eyebrow">{{ eyebrow() }}</p>
          }
          <h1 class="page-header__title">{{ title() }}</h1>
          @if (subtitle()) {
            <p class="page-header__subtitle">{{ subtitle() }}</p>
          }
        </div>
        <div class="page-header__actions">
          <ng-content select="[actions]" />
        </div>
      </div>
    </header>
  `,
  styles: [`
    :host { display: block; width: 100%; }

    .page-header {
      padding-bottom: var(--cb-space-lg);
      border-bottom: 1px solid var(--cb-border);
      margin-bottom: var(--cb-space-xl);
    }

    .page-header__row {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: var(--cb-space-md);
      flex-wrap: wrap;
    }

    .page-header__main { flex: 1 1 280px; }

    .page-header__actions {
      display: flex;
      align-items: center;
      gap: var(--cb-space-xs);
      flex-wrap: wrap;
    }

    .page-header__eyebrow {
      font-size: 11.5px;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      line-height: 1.2;
      color: var(--cb-ink-muted);
      margin-bottom: 6px;
    }

    .page-header__title {
      font-family: var(--cb-font-display);
      font-size: 34px;
      font-weight: 500;
      line-height: 1.12;
      letter-spacing: -0.02em;
      color: var(--cb-ink);
    }

    .page-header__subtitle {
      font-size: 14.5px;
      font-weight: 400;
      line-height: 1.45;
      color: var(--cb-ink-secondary);
      margin-top: 6px;
    }

    @media (max-width: 600px) {
      .page-header__title { font-size: 28px; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageHeaderComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly eyebrow = input<string>('');
}
