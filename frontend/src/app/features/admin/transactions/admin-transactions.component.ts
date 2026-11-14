import { Component, ChangeDetectionStrategy } from '@angular/core';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';

@Component({
  selector: 'app-admin-transactions',
  standalone: true,
  imports: [PageHeaderComponent, EmptyStateComponent],
  template: `
    <app-page-header
      eyebrow="Admin"
      title="Transactions"
      subtitle="Inspect all transactions across all accounts" />
    <app-empty-state
      icon="receipt_long"
      title="Coming soon"
      description="Full transaction inspector with date range, type, and account filters." />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminTransactionsComponent {}

