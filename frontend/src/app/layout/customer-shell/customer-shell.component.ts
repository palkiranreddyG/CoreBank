import {
  Component,
  ChangeDetectionStrategy,
  signal,
  ViewChild,
  inject,
  OnInit,
  OnDestroy,
  AfterViewInit,
  PLATFORM_ID,
} from '@angular/core';
import { isPlatformBrowser, DatePipe } from '@angular/common';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatSidenavModule, MatSidenav } from '@angular/material/sidenav';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatDividerModule } from '@angular/material/divider';
import { BreakpointObserver } from '@angular/cdk/layout';
import { Subscription } from 'rxjs';
import { AuthService } from '../../core';
import {
  NotificationsApiService,
  AppNotification,
} from '../../core/api/notifications-api.service';
import { BalanceToggleComponent } from '../../shared/components/balance-toggle/balance-toggle.component';

interface NavItem {
  label: string;
  icon: string;
  route: string;
  badge?: boolean;
}

const CUSTOMER_NAV: NavItem[] = [
  { label: 'Dashboard',     icon: 'home',            route: '/app/dashboard'     },
  { label: 'Send Money',    icon: 'send',            route: '/app/payments'      },
  { label: 'Accounts',      icon: 'account_balance', route: '/app/accounts'      },
  { label: 'Beneficiaries', icon: 'group',           route: '/app/beneficiaries' },
  { label: 'History',       icon: 'receipt_long',    route: '/app/history'       },
  { label: 'Statements',    icon: 'description',     route: '/app/statements'    },
  { label: 'Notifications', icon: 'notifications',   route: '/app/notifications', badge: true },
  { label: 'Security',      icon: 'shield',          route: '/app/security'      },
  { label: 'Profile',       icon: 'person',          route: '/app/profile'       },
];

@Component({
  selector: 'app-customer-shell',
  standalone: true,
  imports: [
    DatePipe,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    MatSidenavModule,
    MatIconModule,
    MatMenuModule,
    MatDividerModule,
    BalanceToggleComponent,
  ],
  template: `
    <mat-sidenav-container class="shell-container">
      <!-- Left Rail / Mobile Drawer -->
      <mat-sidenav
        #sidenav
        class="shell-rail"
        [mode]="drawerMode()"
        [opened]="drawerOpened()"
        (closedStart)="drawerOpened.set(false)"
        fixedInViewport="true"
        [fixedTopGap]="0"
        role="navigation"
        aria-label="Customer navigation">

        <div class="rail-brand">
          <span class="rail-brand__mark" aria-hidden="true">C</span>
          <div class="rail-brand__text">
            <span class="rail-brand__name">CoreBank</span>
            <span class="rail-brand__sub">Personal Banking</span>
          </div>
        </div>

        <nav class="rail-nav">
          @for (item of navItems; track item.route) {
            <a
              class="rail-nav__item"
              [routerLink]="item.route"
              routerLinkActive="rail-nav__item--active"
              [routerLinkActiveOptions]="{ exact: false }"
              (click)="isMobile() && sidenav.close()"
              [attr.aria-label]="item.label">
              <mat-icon aria-hidden="true">{{ item.icon }}</mat-icon>
              <span class="rail-nav__label">{{ item.label }}</span>
              @if (item.badge && notificationsApi.unreadCount() > 0) {
                <span class="rail-nav__badge cb-tabular">
                  {{ notificationsApi.unreadCount() > 99 ? '99+' : notificationsApi.unreadCount() }}
                </span>
              }
            </a>
          }
        </nav>

        <div class="rail-footer">
          <div class="rail-footer__user">
            <span class="cb-eyebrow">Signed in</span>
            <span class="rail-footer__email">{{ currentUser()?.email }}</span>
          </div>
        </div>
      </mat-sidenav>

      <!-- Main Workspace -->
      <mat-sidenav-content class="shell-content">
        <header class="shell-topbar no-print" role="banner">
          <div class="shell-topbar__left">
            @if (isMobile()) {
              <button
                type="button"
                class="cb-icon-btn shell-topbar__menu-btn"
                (click)="sidenav.toggle()"
                aria-label="Open navigation menu">
                <mat-icon aria-hidden="true">menu</mat-icon>
              </button>
              <span class="shell-topbar__mobile-brand">CoreBank</span>
            } @else {
              <span class="shell-topbar__env">Demo Environment · Simulated OTP &amp; KYC</span>
            }
          </div>

          <div class="shell-topbar__right">
            <app-balance-toggle />

            <button
              type="button"
              class="cb-icon-btn notif-bell-btn"
              (click)="toggleNotifDrawer()"
              [attr.aria-expanded]="notifDrawerOpen()"
              aria-label="Toggle notifications drawer">
              <mat-icon aria-hidden="true">notifications</mat-icon>
              @if (notificationsApi.unreadCount() > 0) {
                <span class="notif-bell-btn__dot cb-tabular" aria-label="Unread notifications">
                  {{ notificationsApi.unreadCount() > 9 ? '9+' : notificationsApi.unreadCount() }}
                </span>
              }
            </button>

            <button
              type="button"
              class="cb-btn cb-btn--secondary cb-btn--sm shell-user-btn"
              [matMenuTriggerFor]="userMenu"
              aria-label="Account menu">
              <mat-icon aria-hidden="true">account_circle</mat-icon>
              <span class="shell-user-btn__email">{{ currentUser()?.email || 'Account' }}</span>
              <mat-icon aria-hidden="true">expand_more</mat-icon>
            </button>

            <mat-menu #userMenu="matMenu">
              <button mat-menu-item routerLink="/app/profile">
                <mat-icon aria-hidden="true">person</mat-icon>
                <span>Profile</span>
              </button>
              <button mat-menu-item routerLink="/app/security">
                <mat-icon aria-hidden="true">shield</mat-icon>
                <span>Security &amp; MPIN</span>
              </button>
              <mat-divider />
              <button mat-menu-item (click)="onSignOut()">
                <mat-icon aria-hidden="true">logout</mat-icon>
                <span>Sign out</span>
              </button>
            </mat-menu>
          </div>
        </header>

        <main id="main-content" class="shell-main" tabindex="-1">
          <router-outlet />
        </main>

        <!-- Mobile Bottom Navigation (<= 768px) -->
        <nav class="shell-bottom-nav no-print" aria-label="Quick mobile navigation">
          <a routerLink="/app/dashboard" routerLinkActive="bottom-nav--active" class="bottom-nav__item">
            <mat-icon aria-hidden="true">home</mat-icon>
            <span>Home</span>
          </a>
          <a routerLink="/app/payments" routerLinkActive="bottom-nav--active" class="bottom-nav__item">
            <mat-icon aria-hidden="true">send</mat-icon>
            <span>Send</span>
          </a>
          <a routerLink="/app/accounts" routerLinkActive="bottom-nav--active" class="bottom-nav__item">
            <mat-icon aria-hidden="true">account_balance</mat-icon>
            <span>Accounts</span>
          </a>
          <a routerLink="/app/history" routerLinkActive="bottom-nav--active" class="bottom-nav__item">
            <mat-icon aria-hidden="true">receipt_long</mat-icon>
            <span>History</span>
          </a>
        </nav>

        <!-- Slide-over Notifications Drawer -->
        @if (notifDrawerOpen()) {
          <div class="notif-backdrop" (click)="closeNotifDrawer()" aria-hidden="true"></div>
          <aside class="notif-drawer" role="dialog" aria-label="Recent notifications">
            <div class="notif-drawer__head">
              <div>
                <h2 class="notif-drawer__title">Notifications</h2>
                <p class="cb-hint">{{ notificationsApi.unreadCount() }} unread</p>
              </div>
              <div class="notif-drawer__head-actions">
                @if (notificationsApi.unreadCount() > 0) {
                  <button type="button" class="cb-btn cb-btn--ghost cb-btn--sm" (click)="markAllDrawerRead()">
                    Mark all read
                  </button>
                }
                <button type="button" class="cb-icon-btn" (click)="closeNotifDrawer()" aria-label="Close notifications">
                  <mat-icon aria-hidden="true">close</mat-icon>
                </button>
              </div>
            </div>

            <div class="notif-drawer__body">
              @if (drawerLoading()) {
                <p class="cb-hint" style="padding: 16px;">Loading notifications…</p>
              } @else if (drawerItems().length === 0) {
                <p class="cb-hint" style="padding: 16px;">You're all caught up. No notifications yet.</p>
              } @else {
                @for (n of drawerItems(); track n.id) {
                  <div class="notif-drawer__item" [class.notif-drawer__item--unread]="!n.read">
                    <div class="notif-drawer__item-top">
                      <strong>{{ n.title }}</strong>
                      <span class="cb-hint">{{ n.createdAt | date:'shortTime' }}</span>
                    </div>
                    <p class="notif-drawer__msg">{{ n.message }}</p>
                    @if (!n.read) {
                      <button type="button" class="cb-btn cb-btn--ghost cb-btn--sm" (click)="markOneRead(n)">
                        Mark read
                      </button>
                    }
                  </div>
                }
              }
            </div>

            <div class="notif-drawer__foot">
              <a routerLink="/app/notifications" (click)="closeNotifDrawer()" class="cb-btn cb-btn--secondary" style="width:100%;">
                View all notifications
              </a>
            </div>
          </aside>
        }
      </mat-sidenav-content>
    </mat-sidenav-container>
  `,
  styleUrl: './customer-shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerShellComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('sidenav') sidenav!: MatSidenav;

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly breakpointObserver = inject(BreakpointObserver);
  private readonly platformId = inject(PLATFORM_ID);
  readonly notificationsApi = inject(NotificationsApiService);

  private bpSub?: Subscription;
  readonly navItems = CUSTOMER_NAV;
  readonly currentUser = this.auth.currentUser;
  readonly isMobile = signal(false);
  readonly drawerMode = signal<'side' | 'over'>('side');
  readonly drawerOpened = signal(true);

  readonly notifDrawerOpen = signal(false);
  readonly drawerLoading = signal(false);
  readonly drawerItems = signal<AppNotification[]>([]);

  ngOnInit(): void {
    this.notificationsApi.refreshUnreadCount().subscribe({ error: () => {} });
  }

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.bpSub = this.breakpointObserver.observe('(max-width: 959px)').subscribe(result => {
      const mobile = result.matches;
      this.isMobile.set(mobile);
      this.drawerMode.set(mobile ? 'over' : 'side');
      this.drawerOpened.set(!mobile);
    });
  }

  ngOnDestroy(): void {
    this.bpSub?.unsubscribe();
  }

  toggleNotifDrawer(): void {
    const next = !this.notifDrawerOpen();
    this.notifDrawerOpen.set(next);
    if (next) {
      this.drawerLoading.set(true);
      this.notificationsApi.list(undefined, 0, 8).subscribe({
        next: res => {
          this.drawerItems.set(res.content ?? []);
          this.drawerLoading.set(false);
        },
        error: () => this.drawerLoading.set(false),
      });
    }
  }

  closeNotifDrawer(): void {
    this.notifDrawerOpen.set(false);
  }

  markOneRead(item: AppNotification): void {
    this.notificationsApi.markRead(item.id).subscribe({
      next: updated => {
        this.drawerItems.update(list => list.map(n => (n.id === updated.id ? updated : n)));
      },
    });
  }

  markAllDrawerRead(): void {
    this.notificationsApi.markAllRead().subscribe({
      next: () => {
        this.drawerItems.update(list => list.map(n => ({ ...n, read: true })));
      },
    });
  }

  onSignOut(): void {
    this.notificationsApi.resetUnreadCount();
    this.auth.logout().subscribe({
      next: () => this.router.navigate(['/login']),
      error: () => {
        this.auth.clearSession();
        this.router.navigate(['/login']);
      },
    });
  }
}
