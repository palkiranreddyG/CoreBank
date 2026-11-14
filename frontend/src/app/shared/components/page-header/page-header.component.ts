import { Component, ChangeDetectionStrategy, input } from '@angular/core';

/**
 * PageHeaderComponent — consistent page title + optional subtitle.
 * Usage: <app-page-header title="Dashboard" subtitle="Overview of your accounts" />
 */
@Component({
  selector: 'app-page-header',
  standalone: true,
  template: `
    <header class="page-header">
      @if (eyebrow()) {
        <p class="page-header__eyebrow">{{ eyebrow() }}</p>
      }
      <h1 class="page-header__title">{{ title() }}</h1>
      @if (subtitle()) {
        <p class="page-header__subtitle">{{ subtitle() }}</p>
      }
    </header>
  `,
  styles: [`
    :host { display: block; }

    .page-header {
      padding-bottom: var(--cb-space-xl);
      border-bottom: 1px solid var(--cb-border);
      margin-bottom: var(--cb-space-xl);
    }

    .page-header__eyebrow {
      font-size: 12px;
      font-weight: 500;
      letter-spacing: 0.28px;
      text-transform: uppercase;
      color: var(--cb-ink-secondary);
      margin-bottom: var(--cb-space-xs);
    }

    .page-header__title {
      font-size: 28px;
      font-weight: 480;
      line-height: 1.2;
      letter-spacing: 0.42px;
      color: var(--cb-ink);
    }

    .page-header__subtitle {
      font-size: 16px;
      font-weight: 360;
      line-height: 1.4;
      color: var(--cb-ink-secondary);
      margin-top: var(--cb-space-xs);
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageHeaderComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly eyebrow = input<string>('');
}

