import { Component, ChangeDetectionStrategy, input, computed } from '@angular/core';

export type AccountStatus = 'ACTIVE' | 'FROZEN' | 'CLOSED' | 'PENDING' | string;

interface StatusConfig {
  label: string;
  cssClass: string;
}

const STATUS_MAP: Record<string, StatusConfig> = {
  ACTIVE:  { label: 'Active',  cssClass: 'status--active'  },
  FROZEN:  { label: 'Frozen',  cssClass: 'status--frozen'  },
  CLOSED:  { label: 'Closed',  cssClass: 'status--closed'  },
  PENDING: { label: 'Pending', cssClass: 'status--pending' },
};

/**
 * StatusChipComponent — accessible color-coded status indicator.
 * Maps ACTIVE/FROZEN/CLOSED/PENDING to distinct accessible colors.
 */
@Component({
  selector: 'app-status-chip',
  standalone: true,
  template: `
    <span
      class="status-chip"
      [class]="config().cssClass"
      [attr.aria-label]="'Status: ' + config().label"
      role="status">
      <span class="status-chip__dot" aria-hidden="true"></span>
      <span class="status-chip__label">{{ config().label }}</span>
    </span>
  `,
  styles: [`
    :host { display: inline-flex; }

    .status-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 10px;
      border-radius: var(--cb-radius-xs);
      font-size: 12px;
      font-weight: 500;
      letter-spacing: 0.28px;
      white-space: nowrap;
    }

    .status-chip__dot {
      width: 6px;
      height: 6px;
      border-radius: var(--cb-radius-full);
      flex-shrink: 0;
    }

    // ACTIVE — green (WCAG AA: 4.5:1 on white)
    .status--active {
      background: var(--cb-status-active-bg);
      color: var(--cb-status-active);

      .status-chip__dot { background: var(--cb-status-active); }
    }

    // FROZEN — amber (WCAG AA: 4.6:1 on white)
    .status--frozen {
      background: var(--cb-status-frozen-bg);
      color: var(--cb-status-frozen);

      .status-chip__dot { background: var(--cb-status-frozen); }
    }

    // CLOSED — slate (WCAG AA: 4.7:1 on white)
    .status--closed {
      background: var(--cb-status-closed-bg);
      color: var(--cb-status-closed);

      .status-chip__dot { background: var(--cb-status-closed); }
    }

    // PENDING — indigo (WCAG AA: 4.5:1 on white)
    .status--pending {
      background: var(--cb-status-pending-bg);
      color: var(--cb-status-pending);

      .status-chip__dot { background: var(--cb-status-pending); }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusChipComponent {
  readonly status = input.required<AccountStatus>();

  readonly config = computed<StatusConfig>(() => {
    const s = this.status().toUpperCase();
    return STATUS_MAP[s] ?? { label: this.status(), cssClass: 'status--closed' };
  });
}

