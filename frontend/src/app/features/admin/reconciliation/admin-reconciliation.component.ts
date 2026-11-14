import { Component, ChangeDetectionStrategy } from '@angular/core';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';

@Component({
  selector: 'app-admin-reconciliation',
  standalone: true,
  imports: [PageHeaderComponent, EmptyStateComponent],
  template: `
    <app-page-header
      eyebrow="Admin"
      title="Reconciliation"
      subtitle="Verify ledger balance invariants" />
    <app-empty-state
      icon="balance"
      title="Coming soon"
      description="Run reconciliation to verify that sum of all account balances equals zero and all transactions are balanced." />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminReconciliationComponent {}

