import { Component, ChangeDetectionStrategy } from '@angular/core';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';

@Component({
  selector: 'app-admin-customers',
  standalone: true,
  imports: [PageHeaderComponent, EmptyStateComponent],
  template: `
    <app-page-header
      eyebrow="Admin"
      title="Customers"
      subtitle="Search and manage customer accounts" />
    <app-empty-state
      icon="people"
      title="Coming soon"
      description="Search customers by name, email, or phone. View full customer profiles." />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminCustomersComponent {}

