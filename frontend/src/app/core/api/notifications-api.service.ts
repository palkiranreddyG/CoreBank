import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, tap } from 'rxjs';

export interface AppNotification {
  id: number;
  type: string;
  title: string;
  message: string;
  read: boolean;
  readAt?: string | null;
  createdAt: string;
}

export interface NotificationPage {
  content: AppNotification[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

@Injectable({ providedIn: 'root' })
export class NotificationsApiService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = '/api/v1/notifications';

  private readonly _unreadCount = signal<number>(0);
  readonly unreadCount = this._unreadCount.asReadonly();

  list(unread?: boolean, page = 0, size = 20): Observable<NotificationPage> {
    let params = new HttpParams()
      .set('page', page.toString())
      .set('size', size.toString());
    if (unread !== undefined) {
      params = params.set('unread', String(unread));
    }
    return this.http.get<NotificationPage>(this.apiUrl, { params });
  }

  refreshUnreadCount(): Observable<{ unreadCount: number }> {
    return this.http.get<{ unreadCount: number }>(`${this.apiUrl}/unread-count`).pipe(
      tap(res => this._unreadCount.set(res.unreadCount ?? 0))
    );
  }

  markRead(id: number): Observable<AppNotification> {
    return this.http.post<AppNotification>(`${this.apiUrl}/${id}/read`, {}).pipe(
      tap(() => {
        this._unreadCount.update(c => Math.max(0, c - 1));
      })
    );
  }

  markAllRead(): Observable<{ updatedCount: number }> {
    return this.http.post<{ updatedCount: number }>(`${this.apiUrl}/read-all`, {}).pipe(
      tap(() => this._unreadCount.set(0))
    );
  }

  resetUnreadCount(): void {
    this._unreadCount.set(0);
  }
}
