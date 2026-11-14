import { Component, ChangeDetectionStrategy } from '@angular/core';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';

@Component({
  selector: 'app-customer-history',
  standalone: true,
  imports: [PageHeaderComponent, EmptyStateComponent],
  template: `
    <app-page-header
      eyebrow="Customer"
      title="Transaction History"
      subtitle="Browse all your past transactions" />
    <app-empty-state
      icon="history"
      title="Coming soon"
      description="Your full transaction history with filters and pagination." />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerHistoryComponent {}

