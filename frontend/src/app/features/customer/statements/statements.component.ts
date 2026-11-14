import { Component, ChangeDetectionStrategy } from '@angular/core';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';

@Component({
  selector: 'app-customer-statements',
  standalone: true,
  imports: [PageHeaderComponent, EmptyStateComponent],
  template: `
    <app-page-header
      eyebrow="Customer"
      title="Statements"
      subtitle="Download and view account statements" />
    <app-empty-state
      icon="description"
      title="Coming soon"
      description="Generate and download detailed account statements for any date range." />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerStatementsComponent {}

