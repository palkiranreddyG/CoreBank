import { Component, ChangeDetectionStrategy, input, computed } from '@angular/core';

export type AccountStatus =
  | 'ACTIVE'
  | 'FROZEN'
  | 'CLOSED'
  | 'PENDING'
  | 'PENDING_EMAIL'
  | 'EMAIL_VERIFIED'
  | 'PROFILE_COMPLETE'
  | 'KYC_PENDING'
  | 'KYC_APPROVED'
  | 'KYC_REJECTED'
  | string;

interface StatusConfig {
  label: string;
  cssClass: string;
}

const STATUS_MAP: Record<string, StatusConfig> = {
  ACTIVE:           { label: 'Active',           cssClass: 'status--active'  },
  KYC_APPROVED:     { label: 'KYC Approved',     cssClass: 'status--active'  },
  COMPLETED:        { label: 'Completed',        cssClass: 'status--active'  },
  FROZEN:           { label: 'Frozen',           cssClass: 'status--frozen'  },
  KYC_PENDING:      { label: 'KYC Under Review', cssClass: 'status--frozen'  },
  PENDING:          { label: 'Pending',          cssClass: 'status--pending' },
  PENDING_EMAIL:    { label: 'Verify Email',     cssClass: 'status--pending' },
  EMAIL_VERIFIED:   { label: 'Email Verified',   cssClass: 'status--pending' },
  PROFILE_COMPLETE: { label: 'Profile Ready',    cssClass: 'status--pending' },
  KYC_REJECTED:     { label: 'KYC Rejected',     cssClass: 'status--rejected' },
  REJECTED:         { label: 'Rejected',         cssClass: 'status--rejected' },
  FAILED:           { label: 'Failed',           cssClass: 'status--rejected' },
  CLOSED:           { label: 'Closed',           cssClass: 'status--closed'  },
};

/**
 * StatusChipComponent — accessible WCAG AA+ status badge.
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
      gap: 6px;
      padding: 4px 10px;
      border-radius: var(--cb-radius-full);
      border: 1px solid transparent;
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.01em;
      white-space: nowrap;
    }

    .status-chip__dot {
      width: 6px;
      height: 6px;
      border-radius: var(--cb-radius-full);
      flex-shrink: 0;
    }

    .status--active {
      background: var(--cb-status-active-bg);
      border-color: rgba(15, 107, 67, 0.20);
      color: var(--cb-status-active);
      .status-chip__dot { background: var(--cb-status-active); }
    }

    .status--frozen {
      background: var(--cb-status-frozen-bg);
      border-color: rgba(140, 78, 0, 0.22);
      color: var(--cb-status-frozen);
      .status-chip__dot { background: var(--cb-status-frozen); }
    }

    .status--closed {
      background: var(--cb-status-closed-bg);
      border-color: var(--cb-border);
      color: var(--cb-status-closed);
      .status-chip__dot { background: var(--cb-status-closed); }
    }

    .status--pending {
      background: var(--cb-status-pending-bg);
      border-color: rgba(20, 50, 88, 0.18);
      color: var(--cb-status-pending);
      .status-chip__dot { background: var(--cb-status-pending); }
    }

    .status--rejected {
      background: var(--cb-error-bg);
      border-color: rgba(180, 35, 24, 0.22);
      color: var(--cb-error);
      .status-chip__dot { background: var(--cb-error); }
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
