import { Component, ChangeDetectionStrategy, input, computed } from '@angular/core';

/**
 * LoadingSkeletonComponent — animated placeholder while content loads.
 */
@Component({
  selector: 'app-loading-skeleton',
  standalone: true,
  template: `
    <div class="skeleton-wrap" [attr.aria-busy]="true" aria-label="Loading…" role="status">
      @for (row of rowList(); track row) {
        <div class="skeleton-row">
          @if (type() === 'card') {
            <div class="skeleton skeleton--card"></div>
          } @else if (type() === 'table') {
            <div class="skeleton skeleton--line skeleton--long"></div>
            <div class="skeleton skeleton--line skeleton--medium"></div>
            <div class="skeleton skeleton--line skeleton--short"></div>
          } @else {
            <div class="skeleton skeleton--line"></div>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }

    .skeleton-wrap {
      display: flex;
      flex-direction: column;
      gap: var(--cb-space-sm);
    }

    .skeleton {
      background: linear-gradient(
        90deg,
        var(--cb-lavender) 25%,
        rgba(237, 236, 251, 0.5) 50%,
        var(--cb-lavender) 75%
      );
      background-size: 200% 100%;
      animation: skeleton-shimmer 1.5s infinite;
      border-radius: var(--cb-radius-sm);
    }

    @media (prefers-reduced-motion: reduce) {
      .skeleton {
        animation: none;
        background: var(--cb-lavender);
      }
    }

    .skeleton--line {
      height: 16px;
      width: 100%;
    }

    .skeleton--long  { width: 80%; }
    .skeleton--medium { width: 55%; }
    .skeleton--short  { width: 35%; }

    .skeleton--card {
      height: 120px;
      width: 100%;
      border-radius: var(--cb-radius-md);
    }

    .skeleton-row {
      display: flex;
      flex-direction: column;
      gap: var(--cb-space-xs);
    }

    @keyframes skeleton-shimmer {
      0%   { background-position: 200% 0; }
      100% { background-position: -200% 0; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoadingSkeletonComponent {
  readonly rows = input<number>(3);
  readonly count = input<number | undefined>(undefined);
  readonly type = input<'line' | 'card' | 'table'>('line');

  readonly rowList = computed(() => {
    const num = this.count() !== undefined ? this.count()! : this.rows();
    return Array.from({ length: Math.max(0, num) }, (_, i) => i);
  });
}
