import { Component, ChangeDetectionStrategy } from '@angular/core';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';

@Component({
  selector: 'app-customer-profile',
  standalone: true,
  imports: [PageHeaderComponent, EmptyStateComponent],
  template: `
    <app-page-header
      eyebrow="Customer"
      title="Profile"
      subtitle="Manage your personal information" />
    <app-empty-state
      icon="person"
      title="Coming soon"
      description="Update your name, phone number, and account preferences." />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerProfileComponent {}

