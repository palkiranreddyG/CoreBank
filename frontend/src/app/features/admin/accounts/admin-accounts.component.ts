import { Component, ChangeDetectionStrategy } from '@angular/core';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';

@Component({
  selector: 'app-admin-accounts',
  standalone: true,
  imports: [PageHeaderComponent, EmptyStateComponent],
  template: `
    <app-page-header
      eyebrow="Admin"
      title="Accounts"
      subtitle="Browse and manage all bank accounts" />
    <app-empty-state
      icon="account_balance"
      title="Coming soon"
      description="Admin account list including system accounts. Freeze, unfreeze, or close accounts." />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminAccountsComponent {}

