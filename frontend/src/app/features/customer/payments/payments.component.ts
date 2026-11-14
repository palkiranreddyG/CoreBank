import { Component, ChangeDetectionStrategy } from '@angular/core';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';

@Component({
  selector: 'app-customer-payments',
  standalone: true,
  imports: [PageHeaderComponent, EmptyStateComponent],
  template: `
    <app-page-header
      eyebrow="Customer"
      title="Payments"
      subtitle="Transfer funds and make payments" />
    <app-empty-state
      icon="send"
      title="Coming soon"
      description="Initiate fund transfers, deposits and withdrawals from here." />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerPaymentsComponent {}

