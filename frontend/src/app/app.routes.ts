import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { guestGuard } from './core/guards/guest.guard';
import { roleGuard } from './core/guards/role.guard';
import { customerGuard } from './core/guards/customer.guard';

export const routes: Routes = [
  // Public landing page (redirects authenticated users to their portal)
  {
    path: '',
    pathMatch: 'full',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./home/home.component').then(m => m.HomeComponent),
  },

  // Auth routes (guest only)
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/auth/login.component').then(m => m.LoginComponent),
  },
  {
    path: 'register',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/auth/register.component').then(m => m.RegisterComponent),
  },
  {
    path: 'verify-email',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/auth/verify-email.component').then(m => m.VerifyEmailComponent),
  },

  // 403 Forbidden
  {
    path: 'forbidden',
    loadComponent: () =>
      import('./features/forbidden/forbidden.component').then(
        m => m.ForbiddenComponent
      ),
  },

  // Customer shell (/app/**)
  {
    path: 'app',
    canActivate: [authGuard, customerGuard],
    loadComponent: () =>
      import('./layout/customer-shell/customer-shell.component').then(
        m => m.CustomerShellComponent
      ),
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/customer/dashboard/dashboard.component').then(
            m => m.CustomerDashboardComponent
          ),
      },
      {
        path: 'accounts',
        loadComponent: () =>
          import('./features/customer/accounts/accounts.component').then(
            m => m.CustomerAccountsComponent
          ),
      },
      {
        path: 'accounts/:id',
        loadComponent: () =>
          import('./features/customer/accounts/account-detail.component').then(
            m => m.AccountDetailComponent
          ),
      },
      {
        path: 'payments',
        loadComponent: () =>
          import('./features/customer/payments/payments.component').then(
            m => m.CustomerPaymentsComponent
          ),
      },
      {
        path: 'history',
        loadComponent: () =>
          import('./features/customer/history/history.component').then(
            m => m.CustomerHistoryComponent
          ),
      },
      {
        path: 'statements',
        loadComponent: () =>
          import('./features/customer/statements/statements.component').then(
            m => m.CustomerStatementsComponent
          ),
      },
      {
        path: 'beneficiaries',
        loadComponent: () =>
          import('./features/customer/beneficiaries/beneficiaries.component').then(
            m => m.CustomerBeneficiariesComponent
          ),
      },
      {
        path: 'notifications',
        loadComponent: () =>
          import('./features/customer/notifications/notifications.component').then(
            m => m.CustomerNotificationsComponent
          ),
      },
      {
        path: 'security',
        loadComponent: () =>
          import('./features/customer/security/security.component').then(
            m => m.CustomerSecurityComponent
          ),
      },
      {
        path: 'profile',
        loadComponent: () =>
          import('./features/customer/profile/profile.component').then(
            m => m.CustomerProfileComponent
          ),
      },
    ],
  },

  // Admin & Teller console (/admin/**)
  {
    path: 'admin',
    canActivate: [authGuard, roleGuard(['ADMIN', 'TELLER'])],
    loadComponent: () =>
      import('./layout/admin-shell/admin-shell.component').then(
        m => m.AdminShellComponent
      ),
    children: [
      { path: '', redirectTo: 'kyc', pathMatch: 'full' },
      {
        path: 'dashboard',
        canActivate: [roleGuard('ADMIN')],
        loadComponent: () =>
          import('./features/admin/dashboard/admin-dashboard.component').then(
            m => m.AdminDashboardComponent
          ),
      },
      {
        path: 'kyc',
        canActivate: [roleGuard(['ADMIN', 'TELLER'])],
        loadComponent: () =>
          import('./features/admin/kyc/admin-kyc.component').then(
            m => m.AdminKycComponent
          ),
      },
      {
        path: 'branch-operations',
        canActivate: [roleGuard(['ADMIN', 'TELLER'])],
        loadComponent: () =>
          import('./features/admin/branch-operations/admin-branch-operations.component').then(
            m => m.AdminBranchOperationsComponent
          ),
      },
      {
        path: 'customers',
        canActivate: [roleGuard(['ADMIN', 'TELLER'])],
        loadComponent: () =>
          import('./features/admin/customers/admin-customers.component').then(
            m => m.AdminCustomersComponent
          ),
      },
      {
        path: 'customers/:id',
        canActivate: [roleGuard(['ADMIN', 'TELLER'])],
        loadComponent: () =>
          import('./features/admin/customers/admin-customer-detail.component').then(
            m => m.AdminCustomerDetailComponent
          ),
      },
      {
        path: 'accounts',
        canActivate: [roleGuard(['ADMIN', 'TELLER'])],
        loadComponent: () =>
          import('./features/admin/accounts/admin-accounts.component').then(
            m => m.AdminAccountsComponent
          ),
      },
      {
        path: 'transactions',
        canActivate: [roleGuard(['ADMIN', 'TELLER'])],
        loadComponent: () =>
          import('./features/admin/transactions/admin-transactions.component').then(
            m => m.AdminTransactionsComponent
          ),
      },
      {
        path: 'interest',
        canActivate: [roleGuard('ADMIN')],
        loadComponent: () =>
          import('./features/admin/interest/admin-interest.component').then(
            m => m.AdminInterestComponent
          ),
      },
      {
        path: 'audit',
        canActivate: [roleGuard('ADMIN')],
        loadComponent: () =>
          import('./features/admin/audit/admin-audit.component').then(
            m => m.AdminAuditComponent
          ),
      },
      {
        path: 'reconciliation',
        canActivate: [roleGuard('ADMIN')],
        loadComponent: () =>
          import('./features/admin/reconciliation/admin-reconciliation.component').then(
            m => m.AdminReconciliationComponent
          ),
      },
    ],
  },

  // Legacy status route (backend ping)
  {
    path: 'status',
    loadComponent: () =>
      import('./home/home.component').then(m => m.HomeComponent),
  },

  // 404 Not Found
  {
    path: '**',
    loadComponent: () =>
      import('./features/not-found/not-found.component').then(
        m => m.NotFoundComponent
      ),
  },
];
