import { Component, ChangeDetectionStrategy, input } from '@angular/core';
import { MoneyPipe } from '../../pipes/money.pipe';

/**
 * MoneyComponent — displays a formatted INR amount with tabular numerals and optional masking.
 */
@Component({
  selector: 'app-money',
  standalone: true,
  imports: [MoneyPipe],
  template: `
    <span
      class="cb-money cb-tabular"
      [class.cb-money--hero]="size() === 'hero'"
      [class.cb-money--large]="size() === 'large'"
      [class.cb-money--small]="size() === 'small'"
      [class.cb-money--masked]="masked()">
      @if (masked()) {
        <span aria-label="Balance hidden">₹ ••••••</span>
      } @else {
        {{ amount() | money }}
      }
    </span>
  `,
  styles: [`
    .cb-money {
      font-variant-numeric: tabular-nums lining-nums;
      font-feature-settings: "tnum" 1, "lnum" 1;
      letter-spacing: -0.015em;
      display: inline-block;
      transition: opacity 220ms var(--cb-ease), transform 220ms var(--cb-ease);
    }
    .cb-money--hero {
      font-family: var(--cb-font-display);
      font-size: clamp(36px, 4vw, 46px);
      font-weight: 600;
      line-height: 1.05;
      letter-spacing: -0.025em;
    }
    .cb-money--large {
      font-family: var(--cb-font-display);
      font-size: 26px;
      font-weight: 500;
      line-height: 1.15;
      letter-spacing: -0.02em;
    }
    .cb-money--small {
      font-size: 13.5px;
      font-weight: 500;
    }
    .cb-money--masked {
      letter-spacing: 0.06em;
      color: var(--cb-ink-muted);
      opacity: 0.9;
    }
    @media (max-width: 600px) {
      .cb-money--hero { font-size: 36px; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MoneyComponent {
  readonly amount = input<number | string | null | undefined>(0);
  readonly size = input<'default' | 'large' | 'small' | 'hero'>('default');
  readonly masked = input<boolean>(false);
}
