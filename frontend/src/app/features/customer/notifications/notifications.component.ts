import { Component, ChangeDetectionStrategy, inject, signal, OnInit } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { LoadingSkeletonComponent } from '../../../shared/components/loading-skeleton/loading-skeleton.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ErrorStateComponent } from '../../../shared/components/error-state/error-state.component';
import { NotificationsApiService, AppNotification } from '../../../core/api/notifications-api.service';
import { ApiError, NotificationService } from '../../../core';

@Component({
  selector: 'app-customer-notifications',
  standalone: true,
  imports: [
    DatePipe,
    MatIconModule,
    PageHeaderComponent,
    LoadingSkeletonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
  ],
  template: `
    <div class="notif-page cb-page-enter">
      <app-page-header
        eyebrow="Inbox"
        title="Notifications"
        subtitle="Account alerts, KYC status updates, and transfer confirmations">
        <div actions class="notif-actions">
          <div class="filter-tabs" role="tablist" aria-label="Filter notifications">
            <button
              type="button"
              role="tab"
              class="cb-btn cb-btn--sm"
              [class.cb-btn--primary]="filter() === 'ALL'"
              [class.cb-btn--secondary]="filter() !== 'ALL'"
              [attr.aria-selected]="filter() === 'ALL'"
              (click)="setFilter('ALL')">
              All
            </button>
            <button
              type="button"
              role="tab"
              class="cb-btn cb-btn--sm"
              [class.cb-btn--primary]="filter() === 'UNREAD'"
              [class.cb-btn--secondary]="filter() !== 'UNREAD'"
              [attr.aria-selected]="filter() === 'UNREAD'"
              (click)="setFilter('UNREAD')">
              Unread ({{ notificationsApi.unreadCount() }})
            </button>
          </div>
          @if (notificationsApi.unreadCount() > 0) {
            <button type="button" class="cb-btn cb-btn--secondary cb-btn--sm" (click)="markAll()">
              Mark all read
            </button>
          }
        </div>
      </app-page-header>

      @if (loading()) {
        <app-loading-skeleton type="card" [rows]="4" />
      } @else if (error()) {
        <app-error-state title="Could not load notifications" [message]="error()!" (retry)="load()" />
      } @else if (items().length === 0) {
        <app-empty-state
          icon="notifications_none"
          [title]="filter() === 'UNREAD' ? 'No unread notifications' : 'No notifications yet'"
          description="Alerts for transfers, KYC updates, and security changes will appear here." />
      } @else {
        <div class="notif-list" role="list">
          @for (n of items(); track n.id) {
            <article class="cb-card notif-row" [class.notif-row--unread]="!n.read" role="listitem">
              <div class="notif-row__body">
                <div class="notif-row__top">
                  <div class="notif-row__title-wrap">
                    @if (!n.read) {
                      <span class="unread-dot" aria-label="Unread"></span>
                    }
                    <h2 class="notif-row__title">{{ n.title }}</h2>
                    <span class="cb-eyebrow">{{ n.type }}</span>
                  </div>
                  <span class="cb-hint cb-tabular">{{ n.createdAt | date:'medium' }}</span>
                </div>
                <p class="notif-row__msg">{{ n.message }}</p>
              </div>
              @if (!n.read) {
                <button type="button" class="cb-btn cb-btn--secondary cb-btn--sm" (click)="markRead(n)">
                  Mark read
                </button>
              }
            </article>
          }
        </div>

        @if (totalPages() > 1) {
          <div class="cb-pagination">
            <span>Page {{ page() + 1 }} of {{ totalPages() }}</span>
            <div class="cb-pagination__controls">
              <button type="button" class="cb-btn cb-btn--secondary cb-btn--sm" [disabled]="page() === 0" (click)="goPage(page() - 1)">Previous</button>
              <button type="button" class="cb-btn cb-btn--secondary cb-btn--sm" [disabled]="page() >= totalPages() - 1" (click)="goPage(page() + 1)">Next</button>
            </div>
          </div>
        }
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .notif-actions { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
    .filter-tabs { display: flex; gap: 6px; }
    .notif-list { display: flex; flex-direction: column; gap: 10px; }
    .notif-row {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; flex-wrap: wrap;
      &--unread { border-left: 3px solid var(--cb-primary); background: var(--cb-surface-tint); }
      &__body { flex: 1 1 280px; }
      &__top { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex-wrap: wrap; }
      &__title-wrap { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      &__title { font-size: 15.5px; font-weight: 600; color: var(--cb-ink); }
      &__msg { font-size: 14px; color: var(--cb-ink-secondary); margin-top: 6px; }
    }
    .unread-dot { width: 8px; height: 8px; border-radius: 9999px; background: var(--cb-primary); display: inline-block; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerNotificationsComponent implements OnInit {
  readonly notificationsApi = inject(NotificationsApiService);
  private readonly toast = inject(NotificationService);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly filter = signal<'ALL' | 'UNREAD'>('ALL');
  readonly page = signal(0);
  readonly totalPages = signal(0);
  readonly items = signal<AppNotification[]>([]);

  ngOnInit(): void {
    this.load();
    this.notificationsApi.refreshUnreadCount().subscribe({ error: () => {} });
  }

  setFilter(f: 'ALL' | 'UNREAD'): void {
    this.filter.set(f);
    this.page.set(0);
    this.load();
  }

  goPage(p: number): void {
    this.page.set(p);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    const unread = this.filter() === 'UNREAD' ? true : undefined;
    this.notificationsApi.list(unread, this.page(), 20).subscribe({
      next: res => {
        this.items.set(res.content ?? []);
        this.totalPages.set(res.totalPages ?? 0);
        this.loading.set(false);
      },
      error: (err: ApiError) => {
        this.error.set(err?.message || 'Unable to load notifications.');
        this.loading.set(false);
      },
    });
  }

  markRead(n: AppNotification): void {
    this.notificationsApi.markRead(n.id).subscribe({
      next: updated => {
        if (this.filter() === 'UNREAD') {
          this.items.update(list => list.filter(x => x.id !== updated.id));
        } else {
          this.items.update(list => list.map(x => (x.id === updated.id ? updated : x)));
        }
      },
      error: (err: ApiError) => this.toast.error(err?.message || 'Failed to mark as read.'),
    });
  }

  markAll(): void {
    this.notificationsApi.markAllRead().subscribe({
      next: () => {
        if (this.filter() === 'UNREAD') {
          this.items.set([]);
        } else {
          this.items.update(list => list.map(x => ({ ...x, read: true })));
        }
        this.toast.success('All notifications marked as read.');
      },
      error: (err: ApiError) => this.toast.error(err?.message || 'Failed to update notifications.'),
    });
  }
}
