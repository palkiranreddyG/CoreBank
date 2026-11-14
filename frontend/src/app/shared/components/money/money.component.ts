import { Component, ChangeDetectionStrategy, input } from '@angular/core';
import { MoneyPipe } from '../../pipes/money.pipe';

/**
 * MoneyComponent — displays a formatted INR amount with tabular numerals.
 * Usage: <app-money [amount]="balance" />
 */
@Component({
  selector: 'app-money',
  standalone: true,
  imports: [MoneyPipe],
  template: `
    <span class="cb-money cb-tabular" [class.cb-money--large]="size() === 'large'" [class.cb-money--small]="size() === 'small'">
      {{ amount() | money }}
    </span>
  `,
  styles: [`
    .cb-money {
      font-variant-numeric: tabular-nums;
      font-feature-settings: "tnum";
      letter-spacing: -0.01em;
    }
    .cb-money--large {
      font-size: 28px;
      font-weight: 480;
      line-height: 1.2;
    }
    .cb-money--small {
      font-size: 14px;
      font-weight: 420;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MoneyComponent {
  readonly amount = input<number | string | null | undefined>(0);
  readonly size = input<'default' | 'large' | 'small'>('default');
}

