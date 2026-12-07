import {
  Component,
  ChangeDetectionStrategy,
  signal,
  computed,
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
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatListModule } from '@angular/material/list';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatDividerModule } from '@angular/material/divider';
import { MatChipsModule } from '@angular/material/chips';
import { BreakpointObserver } from '@angular/cdk/layout';
import { Subscription } from 'rxjs';
import { AuthService, NotificationService } from '../../core';
import { AdminService } from '../../core/api/admin.service';
import {
  NotificationsApiService,
  AppNotification,
} from '../../core/api/notifications-api.service';

interface NavItem {
  label: string;
  icon: string;
  route: string;
  kycBadge?: boolean;
  adminOnly?: boolean;
}

const ADMIN_NAV: NavItem[] = [
  { label: 'Dashboard',       icon: 'dashboard',       route: '/admin/dashboard',      adminOnly: true  },
  { label: 'KYC Review',      icon: 'verified_user',   route: '/admin/kyc',               kycBadge: true   },
  { label: 'Branch Operations', icon: 'point_of_sale', route: '/admin/branch-operations'                    },
  { label: 'Customers',       icon: 'people',          route: '/admin/customers'                           },
  { label: 'Accounts',        icon: 'account_balance', route: '/admin/accounts'                         },
  { label: 'Transactions',    icon: 'receipt_long',    route: '/admin/transactions'                     },
  { label: 'Interest',        icon: 'percent',         route: '/admin/interest',       adminOnly: true  },
  { label: 'Audit',           icon: 'policy',          route: '/admin/audit',          adminOnly: true  },
  { label: 'Reconciliation',  icon: 'balance',         route: '/admin/reconciliation', adminOnly: true  },
];

@Component({
  selector: 'app-admin-shell',
  standalone: true,
  imports: [
    DatePipe,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    MatSidenavModule,
    MatToolbarModule,
    MatListModule,
    MatIconModule,
    MatButtonModule,
    MatMenuModule,
    MatDividerModule,
    MatChipsModule,
  ],
  template: `
    <mat-sidenav-container class="shell-container">

      <!-- Admin Sidebar -->
      <mat-sidenav
        #sidenav
        class="shell-sidenav"
        [mode]="drawerMode()"
        [opened]="drawerOpened()"
        (closedStart)="drawerOpened.set(false)"
        fixedInViewport="true"
        role="navigation"
        aria-label="Admin navigation">

        <svg class="rail-wave" viewBox="0 0 248 800" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="cb-admin-rail-wave" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#dbe5f2" stop-opacity="0.16" />
              <stop offset="60%" stop-color="#3d5f91" stop-opacity="0.22" />
              <stop offset="100%" stop-color="#0f2342" stop-opacity="0.05" />
            </linearGradient>
          </defs>
          <path d="M-20 180 C 60 120, 160 260, 268 170 L 268 480 C 170 400, 70 520, -20 430 Z" fill="url(#cb-admin-rail-wave)" />
          <path d="M-20 560 C 80 480, 170 640, 268 540 L 268 820 L -20 820 Z" fill="url(#cb-admin-rail-wave)" />
        </svg>

        <!-- Brand -->
        <div class="sidenav-brand">
          <span class="rail-brand__mark" aria-hidden="true">C</span>
          <div class="sidenav-brand__text">
            <span class="sidenav-brand__name">CoreBank</span>
            <span class="sidenav-brand__badge cb-eyebrow">{{ isAdmin() ? 'Admin' : 'Teller' }}</span>
          </div>
        </div>

        <mat-divider />

        <!-- Nav items -->
        <nav class="sidenav-nav">
          <mat-nav-list>
            @for (item of visibleNavItems(); track item.route) {
              <a
                mat-list-item
                class="sidenav-nav__item"
                [routerLink]="item.route"
                routerLinkActive="sidenav-nav__item--active"
                [routerLinkActiveOptions]="{ exact: false }"
                (click)="isMobile() && sidenav.close()"
                [attr.aria-label]="item.label">
                <mat-icon matListItemIcon>{{ item.icon }}</mat-icon>
                <span matListItemTitle class="sidenav-nav__title-row">
                  <span>{{ item.label }}</span>
                  @if (item.kycBadge && adminService.pendingKycCount() > 0) {
                    <span class="kyc-nav-badge cb-tabular">
                      {{ adminService.pendingKycCount() > 99 ? '99+' : adminService.pendingKycCount() }}
                    </span>
                  }
                </span>
              </a>
            }
          </mat-nav-list>
        </nav>

        <div class="rail-footer">
          <div class="rail-footer__user">
            <span class="cb-eyebrow">Signed in</span>
            <span class="rail-footer__email">{{ currentUser()?.email }}</span>
          </div>
          <button type="button" class="rail-signout-btn" (click)="onSignOut()">
            <mat-icon aria-hidden="true">logout</mat-icon>
            <span>Sign out</span>
          </button>
        </div>
      </mat-sidenav>

      <!-- Main content area -->
      <mat-sidenav-content class="shell-content">

        <!-- Top bar -->
        <header class="shell-topbar" role="banner">
          <div class="shell-topbar__left">
            <button
              mat-icon-button
              (click)="sidenav.toggle()"
              aria-label="Toggle admin navigation menu"
              class="shell-topbar__menu-btn">
              <mat-icon>menu</mat-icon>
            </button>
            <span class="shell-topbar__app-name">CoreBank</span>
            <span class="shell-topbar__admin-badge">{{ isAdmin() ? 'Admin Console' : 'Teller Console' }}</span>
          </div>

          <div class="shell-topbar__right">
            <button
              type="button"
              class="cb-icon-btn notif-bell-btn"
              (click)="toggleNotifDrawer()"
              [attr.aria-expanded]="notifDrawerOpen()"
              aria-label="Toggle admin notifications drawer">
              <mat-icon aria-hidden="true">notifications</mat-icon>
              @if (notificationsApi.unreadCount() > 0) {
                <span class="notif-bell-btn__dot cb-tabular" aria-label="Unread notifications">
                  {{ notificationsApi.unreadCount() > 99 ? '99+' : notificationsApi.unreadCount() }}
                </span>
              }
            </button>

            <button
              type="button"
              class="cb-btn cb-btn--secondary cb-btn--sm shell-topbar__user-btn"
              [matMenuTriggerFor]="userMenu"
              aria-label="Admin user menu">
              <span class="shell-user-avatar" aria-hidden="true">{{ (currentUser()?.email || 'AD').slice(0, 2).toUpperCase() }}</span>
              <span class="shell-topbar__user-label">{{ currentUser()?.email || 'Admin' }}</span>
              <mat-icon aria-hidden="true">expand_more</mat-icon>
            </button>

            <mat-menu #userMenu="matMenu">
              <button mat-menu-item (click)="onSignOut()">
                <mat-icon>logout</mat-icon>
                Sign out
              </button>
            </mat-menu>
          </div>
        </header>

        <!-- Page content -->
        <main id="main-content" class="shell-main" tabindex="-1">
          <router-outlet />
        </main>

        <!-- Slide-over Admin Notifications Drawer -->
        @if (notifDrawerOpen()) {
          <div class="notif-backdrop" (click)="closeNotifDrawer()" aria-hidden="true"></div>
          <aside class="notif-drawer" role="dialog" aria-label="Admin notifications">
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
                <p class="cb-hint" style="padding: 16px;">No notifications yet.</p>
              } @else {
                @for (n of drawerItems(); track n.id) {
                  <div class="notif-drawer__item" [class.notif-drawer__item--unread]="!n.read">
                    <div class="notif-drawer__item-top">
                      <strong>{{ n.title }}</strong>
                      <span class="cb-hint">{{ n.createdAt | date:'shortTime' }}</span>
                    </div>
                    <p class="notif-drawer__msg">{{ n.message }}</p>
                    <div style="display:flex; gap:8px; align-items:center;">
                      @if (n.type === 'KYC_SUBMITTED') {
                        <a routerLink="/admin/kyc" (click)="closeNotifDrawer()" class="cb-btn cb-btn--secondary cb-btn--sm">
                          Open KYC Queue
                        </a>
                      }
                      @if (!n.read) {
                        <button type="button" class="cb-btn cb-btn--ghost cb-btn--sm" (click)="markOneRead(n)">
                          Mark read
                        </button>
                      }
                    </div>
                  </div>
                }
              }
            </div>
          </aside>
        }

      </mat-sidenav-content>
    </mat-sidenav-container>
  `,
  styleUrl: './admin-shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminShellComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('sidenav') sidenav!: MatSidenav;

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly notification = inject(NotificationService);
  readonly adminService = inject(AdminService);
  readonly notificationsApi = inject(NotificationsApiService);
  protected readonly currentUser = this.auth.currentUser;
  protected readonly isAdmin = this.auth.isAdmin;

  protected readonly visibleNavItems = computed(() =>
    ADMIN_NAV.filter(item => !item.adminOnly || this.auth.isAdmin())
  );
  protected readonly drawerMode = signal<'side' | 'over'>('side');
  protected readonly drawerOpened = signal(true);
  protected readonly isMobile = signal(false);

  readonly notifDrawerOpen = signal(false);
  readonly drawerLoading = signal(false);
  readonly drawerItems = signal<AppNotification[]>([]);

  private readonly breakpoints = inject(BreakpointObserver);
  private readonly platformId = inject(PLATFORM_ID);
  private sub?: Subscription;
  private liveSub?: Subscription;

  ngOnInit(): void {
    this.notificationsApi.refreshUnreadCount().subscribe({ error: () => {} });
    this.adminService.getPendingKycCount().subscribe({ error: () => {} });
    this.notificationsApi.connectStream(() => this.auth.accessToken());

    this.liveSub = this.notificationsApi.liveNotification$.subscribe(n => {
      this.notification.info(`${n.title}: ${n.message}`);
      if (n.type === 'KYC_SUBMITTED') {
        this.adminService.getPendingKycCount().subscribe({ error: () => {} });
      }
      if (this.notifDrawerOpen()) {
        this.drawerItems.update(list => [n, ...list]);
      }
    });
  }

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.sub = this.breakpoints
      .observe('(max-width: 900px)')
      .subscribe((state: { matches: boolean }) => {
        const mobile = state.matches;
        this.isMobile.set(mobile);
        this.drawerMode.set(mobile ? 'over' : 'side');
        this.drawerOpened.set(!mobile);
      });
  }

  toggleNotifDrawer(): void {
    const next = !this.notifDrawerOpen();
    this.notifDrawerOpen.set(next);
    if (next) {
      this.drawerLoading.set(true);
      this.notificationsApi.list(undefined, 0, 12).subscribe({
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

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.liveSub?.unsubscribe();
    this.notificationsApi.disconnectStream();
  }
}
