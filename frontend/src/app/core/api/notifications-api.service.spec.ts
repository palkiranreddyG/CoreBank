import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NotificationsApiService } from './notifications-api.service';

describe('NotificationsApiService', () => {
  let service: NotificationsApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [NotificationsApiService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(NotificationsApiService);
    http = TestBed.inject(HttpTestingController);
  });

  it('updates unreadCount signal on refresh, markRead, and markAllRead', () => {
    service.refreshUnreadCount().subscribe();
    http.expectOne('/api/v1/notifications/unread-count').flush({ unreadCount: 3 });
    expect(service.unreadCount()).toBe(3);

    service.markRead(55).subscribe();
    http.expectOne('/api/v1/notifications/55/read').flush({ id: 55, read: true });
    expect(service.unreadCount()).toBe(2);

    service.markAllRead().subscribe();
    http.expectOne('/api/v1/notifications/read-all').flush({ updatedCount: 2 });
    expect(service.unreadCount()).toBe(0);
  });
});
