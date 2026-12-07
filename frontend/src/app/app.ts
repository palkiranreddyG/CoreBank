import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  template: `
    <div class="cb-backdrop" aria-hidden="true">
      <div class="cb-backdrop__orb cb-backdrop__orb--cream"></div>
      <div class="cb-backdrop__orb cb-backdrop__orb--mist"></div>
      <div class="cb-backdrop__orb cb-backdrop__orb--lilac"></div>
      <svg class="cb-backdrop__wave" viewBox="0 0 1440 900" preserveAspectRatio="none">
        <defs>
          <linearGradient id="cb-bg-wave-a" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#3d5f91" stop-opacity="0.16" />
            <stop offset="50%" stop-color="#dbe5f2" stop-opacity="0.34" />
            <stop offset="100%" stop-color="#eaeff8" stop-opacity="0.12" />
          </linearGradient>
          <linearGradient id="cb-bg-wave-b" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#1b3a63" stop-opacity="0.11" />
            <stop offset="60%" stop-color="#dbe5f2" stop-opacity="0.24" />
            <stop offset="100%" stop-color="#f5f0e8" stop-opacity="0.06" />
          </linearGradient>
        </defs>
        <path d="M-80 620 C 260 480, 560 720, 920 500 C 1180 340, 1340 220, 1520 120 L 1520 940 L -80 940 Z" fill="url(#cb-bg-wave-a)" />
        <path d="M-80 740 C 320 620, 620 420, 980 540 C 1220 620, 1360 440, 1520 320 L 1520 940 L -80 940 Z" fill="url(#cb-bg-wave-b)" />
      </svg>
    </div>
    <a class="cb-skip-link" href="#main-content">Skip to main content</a>
    <router-outlet />
  `,
  styles: [],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {}

export const App = AppComponent;
