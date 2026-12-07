import { Component, ChangeDetectionStrategy, input, computed } from '@angular/core';

/**
 * LoadingSkeletonComponent — warm stone shimmer placeholder while content loads.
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
        var(--cb-surface-subtle) 25%,
        var(--cb-surface) 50%,
        var(--cb-surface-subtle) 75%
      );
      background-size: 200% 100%;
      animation: cb-shimmer 1.4s infinite linear;
      border-radius: var(--cb-radius-sm);
    }

    @media (prefers-reduced-motion: reduce) {
      .skeleton {
        animation: none;
        background: var(--cb-surface-subtle);
      }
    }

    .skeleton--line { height: 15px; width: 100%; }
    .skeleton--long { width: 82%; }
    .skeleton--medium { width: 58%; }
    .skeleton--short { width: 34%; }
    .skeleton--card { height: 112px; width: 100%; border-radius: var(--cb-radius-md); }
    .skeleton-row { display: flex; flex-direction: column; gap: 8px; }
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
