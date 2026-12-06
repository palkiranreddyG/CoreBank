import { Injectable, inject, signal, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, Subject, tap } from 'rxjs';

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
  private readonly platformId = inject(PLATFORM_ID);
  private readonly apiUrl = '/api/v1/notifications';

  private readonly _unreadCount = signal<number>(0);
  readonly unreadCount = this._unreadCount.asReadonly();

  private readonly _liveNotification$ = new Subject<AppNotification>();
  readonly liveNotification$ = this._liveNotification$.asObservable();

  private streamAbort?: AbortController;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private streamActive = false;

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
    this.disconnectStream();
  }

  /**
   * Opens an authenticated Server-Sent Events (SSE) stream using fetch() with Bearer token header.
   * Automatically refreshes unreadCount and emits live notifications as they commit on the backend.
   */
  connectStream(getToken: () => string | null): void {
    if (!isPlatformBrowser(this.platformId) || this.streamActive) {
      return;
    }
    this.streamActive = true;
    this.openSseLoop(getToken);
  }

  disconnectStream(): void {
    this.streamActive = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }
    if (this.streamAbort) {
      this.streamAbort.abort();
      this.streamAbort = undefined;
    }
  }

  private async openSseLoop(getToken: () => string | null): Promise<void> {
    if (!this.streamActive) return;

    const token = getToken();
    if (!token) {
      this.scheduleReconnect(getToken, 2000);
      return;
    }

    const controller = new AbortController();
    this.streamAbort = controller;

    try {
      const response = await fetch(`${this.apiUrl}/stream`, {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        this.scheduleReconnect(getToken, 5000);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (this.streamActive) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const rawEvent = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          this.handleSseChunk(rawEvent);
          boundary = buffer.indexOf('\n\n');
        }
      }
    } catch {
      // Aborted intentionally or transient disconnect
    }

    if (this.streamActive) {
      this.scheduleReconnect(getToken, 3000);
    }
  }

  private scheduleReconnect(getToken: () => string | null, delayMs: number): void {
    if (!this.streamActive) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      if (this.streamActive) {
        void this.openSseLoop(getToken);
      }
    }, delayMs);
  }

  private handleSseChunk(rawEvent: string): void {
    const lines = rawEvent.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (eventName === 'notification' && dataLines.length > 0) {
      try {
        const parsed = JSON.parse(dataLines.join('\n')) as AppNotification;
        this._unreadCount.update(c => c + 1);
        this._liveNotification$.next(parsed);
      } catch {
        // Ignore malformed frame
      }
    }
  }
}
