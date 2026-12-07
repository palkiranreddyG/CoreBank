import { Component, ChangeDetectionStrategy, input } from '@angular/core';
import { MoneyComponent } from '../money/money.component';

/**
 * StatCardComponent — crisp hairline metric card with Source Serif 4 numerals.
 */
@Component({
  selector: 'app-stat-card',
  standalone: true,
  imports: [MoneyComponent],
  template: `
    <div class="stat-card" [attr.aria-label]="label() + ': ' + (isMoney() ? '' : value())">
      <p class="stat-card__label">{{ label() }}</p>
      <div class="stat-card__value">
        @if (isMoney()) {
          <app-money [amount]="value()" size="large" [masked]="masked()" />
        } @else {
          <span class="stat-card__text cb-tabular">{{ value() }}</span>
        }
      </div>
      @if (trend()) {
        <p class="stat-card__trend" [class.stat-card__trend--positive]="trendPositive()" [class.stat-card__trend--negative]="!trendPositive()">
          {{ trend() }}
        </p>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }

    .stat-card {
      background: var(--cb-surface);
      border-radius: var(--cb-radius-md);
      padding: var(--cb-space-lg);
      border: 1px solid var(--cb-border);
      box-shadow: var(--cb-shadow-1);
      height: 100%;
    }

    .stat-card__label {
      font-size: 11.5px;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      line-height: 1.2;
      color: var(--cb-ink-muted);
      margin-bottom: var(--cb-space-xs);
    }

    .stat-card__value { margin-bottom: 4px; }

    .stat-card__text {
      font-family: var(--cb-font-display);
      font-size: 26px;
      font-weight: 500;
      line-height: 1.2;
      color: var(--cb-ink);
      font-variant-numeric: tabular-nums;
    }

    .stat-card__trend {
      font-size: 12.5px;
      font-weight: 500;
    }

    .stat-card__trend--positive { color: var(--cb-success); }
    .stat-card__trend--negative { color: var(--cb-error); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatCardComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string | number>();
  readonly isMoney = input<boolean>(false);
  readonly masked = input<boolean>(false);
  readonly trend = input<string>('');
  readonly trendPositive = input<boolean>(true);
}
