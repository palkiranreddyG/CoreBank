import { Component, ChangeDetectionStrategy } from '@angular/core';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';

@Component({
  selector: 'app-admin-audit',
  standalone: true,
  imports: [PageHeaderComponent, EmptyStateComponent],
  template: `
    <app-page-header
      eyebrow="Admin"
      title="Audit Log"
      subtitle="View append-only audit records" />
    <app-empty-state
      icon="policy"
      title="Coming soon"
      description="Browse audit events filtered by actor, action, and date range." />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminAuditComponent {}

