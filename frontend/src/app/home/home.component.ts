import { Component, OnInit, HostListener, signal, inject, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';

export interface PingResponse {
  status: string;
  service: string;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeComponent implements OnInit {
  private readonly http = inject(HttpClient);

  readonly pingData = signal<PingResponse | null>(null);
  readonly correlationId = signal<string | null>(null);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  readonly scrolled = signal<boolean>(false);
  readonly mobileMenuOpen = signal<boolean>(false);

  ngOnInit(): void {
    this.checkHealth();
    this.updateScrolledState();
  }

  @HostListener('window:scroll')
  onWindowScroll(): void {
    this.updateScrolledState();
  }

  private updateScrolledState(): void {
    if (typeof window !== 'undefined') {
      this.scrolled.set(window.scrollY > 18);
    }
  }

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update(open => !open);
  }

  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  scrollTo(event: Event, sectionId: string): void {
    event.preventDefault();
    this.closeMobileMenu();
    if (typeof document === 'undefined') return;
    const target = document.getElementById(sectionId);
    if (!target) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'start',
    });
  }

  checkHealth(): void {
    this.loading.set(true);
    this.error.set(null);

    this.http.get<PingResponse>('/api/v1/ping', { observe: 'response' }).subscribe({
      next: (response) => {
        this.pingData.set(response.body);
        this.correlationId.set(response.headers.get('X-Correlation-Id'));
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err.message || 'Failed to connect to CoreBank backend service.');
        this.loading.set(false);
      }
    });
  }
}
