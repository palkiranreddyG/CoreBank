import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { BalanceVisibilityService } from '../../services/balance-visibility.service';

/**
 * Accessible toggle button for hiding or revealing monetary balances.
 */
@Component({
  selector: 'app-balance-toggle',
  standalone: true,
  imports: [MatIconModule],
  template: `
    <button
      type="button"
      class="cb-btn cb-btn--secondary cb-btn--sm balance-toggle"
      (click)="visibility.toggle()"
      [attr.aria-pressed]="visibility.hidden()"
      [attr.aria-label]="visibility.hidden() ? 'Show balances' : 'Hide balances'">
      <mat-icon aria-hidden="true">{{ visibility.hidden() ? 'visibility' : 'visibility_off' }}</mat-icon>
      <span>{{ visibility.hidden() ? 'Show balances' : 'Hide balances' }}</span>
    </button>
  `,
  styles: [`
    .balance-toggle { font-size: 13px; }
    @media (max-width: 480px) {
      .balance-toggle { padding: 0 10px; }
      .balance-toggle span { display: none; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BalanceToggleComponent {
  readonly visibility = inject(BalanceVisibilityService);
}
