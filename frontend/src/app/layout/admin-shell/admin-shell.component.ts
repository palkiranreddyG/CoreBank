import {
  Component,
  ChangeDetectionStrategy,
  signal,
  ViewChild,
  inject,
  OnDestroy,
  AfterViewInit,
  PLATFORM_ID,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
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
import { AuthService } from '../../core';

interface NavItem {
  label: string;
  icon: string;
  route: string;
}

const ADMIN_NAV: NavItem[] = [
  { label: 'Dashboard',       icon: 'dashboard',          route: '/admin/dashboard'       },
  { label: 'Customers',       icon: 'people',             route: '/admin/customers'       },
  { label: 'Accounts',        icon: 'account_balance',    route: '/admin/accounts'        },
  { label: 'Transactions',    icon: 'receipt_long',       route: '/admin/transactions'    },
  { label: 'Interest',        icon: 'percent',            route: '/admin/interest'        },
  { label: 'Audit',           icon: 'policy',             route: '/admin/audit'           },
  { label: 'Reconciliation',  icon: 'balance',            route: '/admin/reconciliation'  },
];

@Component({
  selector: 'app-admin-shell',
  standalone: true,
  imports: [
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

        <!-- Brand -->
        <div class="sidenav-brand">
          <span class="sidenav-brand__dot" aria-hidden="true"></span>
          <div class="sidenav-brand__text">
            <span class="sidenav-brand__name">CoreBank</span>
            <span class="sidenav-brand__badge">Admin</span>
          </div>
        </div>

        <mat-divider />

        <!-- Nav items -->
        <nav class="sidenav-nav">
          <mat-nav-list>
            @for (item of navItems; track item.route) {
              <a
                mat-list-item
                class="sidenav-nav__item"
                [routerLink]="item.route"
                routerLinkActive="sidenav-nav__item--active"
                [routerLinkActiveOptions]="{ exact: false }"
                (click)="isMobile() && sidenav.close()"
                [attr.aria-label]="item.label">
                <mat-icon matListItemIcon>{{ item.icon }}</mat-icon>
                <span matListItemTitle>{{ item.label }}</span>
              </a>
            }
          </mat-nav-list>
        </nav>
      </mat-sidenav>

      <!-- Main content area -->
      <mat-sidenav-content class="shell-content">

        <!-- Top bar -->
        <header class="shell-topbar" role="banner">
          <div class="shell-topbar__left">
            @if (isMobile()) {
              <button
                mat-icon-button
                (click)="sidenav.toggle()"
                aria-label="Toggle admin navigation menu"
                class="shell-topbar__menu-btn">
                <mat-icon>menu</mat-icon>
              </button>
            }
            <span class="shell-topbar__app-name">CoreBank</span>
            <span class="shell-topbar__admin-badge">Admin Console</span>
          </div>

          <div class="shell-topbar__right">
            <button
              mat-button
              [matMenuTriggerFor]="userMenu"
              class="shell-topbar__user-btn"
              aria-label="Admin user menu">
              <mat-icon>admin_panel_settings</mat-icon>
              <span class="shell-topbar__user-label">{{ currentUser()?.email || 'Admin' }}</span>
              <mat-icon>arrow_drop_down</mat-icon>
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

      </mat-sidenav-content>
    </mat-sidenav-container>
  `,
  styleUrl: './admin-shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminShellComponent implements AfterViewInit, OnDestroy {
  @ViewChild('sidenav') sidenav!: MatSidenav;

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly currentUser = this.auth.currentUser;

  protected readonly navItems = ADMIN_NAV;
  protected readonly drawerMode = signal<'side' | 'over'>('side');
  protected readonly drawerOpened = signal(true);
  protected readonly isMobile = signal(false);

  private readonly breakpoints = inject(BreakpointObserver);
  private readonly platformId = inject(PLATFORM_ID);
  private sub?: Subscription;

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.sub = this.breakpoints
      .observe('(max-width: 900px)')
      .subscribe(state => {
        const mobile = state.matches;
        this.isMobile.set(mobile);
        this.drawerMode.set(mobile ? 'over' : 'side');
        this.drawerOpened.set(!mobile);
      });
  }

  onSignOut(): void {
    this.auth.logout().subscribe({
      next: () => this.router.navigate(['/login']),
      error: () => this.router.navigate(['/login']),
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
