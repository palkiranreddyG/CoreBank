import { Component, ChangeDetectionStrategy } from '@angular/core';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';

@Component({
  selector: 'app-admin-interest',
  standalone: true,
  imports: [PageHeaderComponent, EmptyStateComponent],
  template: `
    <app-page-header
      eyebrow="Admin"
      title="Interest"
      subtitle="Manage interest configurations and run monthly jobs" />
    <app-empty-state
      icon="percent"
      title="Coming soon"
      description="Configure interest rates, run interest accrual jobs, and view monthly interest reports." />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminInterestComponent {}

