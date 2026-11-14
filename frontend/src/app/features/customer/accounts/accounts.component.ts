import { Component, ChangeDetectionStrategy } from '@angular/core';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';

@Component({
  selector: 'app-customer-accounts',
  standalone: true,
  imports: [PageHeaderComponent, EmptyStateComponent],
  template: `
    <app-page-header
      eyebrow="Customer"
      title="Accounts"
      subtitle="View and manage your savings and current accounts" />
    <app-empty-state
      icon="account_balance"
      title="Coming soon"
      description="Your accounts list will show balances, account numbers, and account actions." />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerAccountsComponent {}

