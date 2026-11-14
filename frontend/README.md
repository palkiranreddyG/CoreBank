# CorebankFrontend

CoreBank retail and administrative banking client built with Angular 21 (standalone components, signals, OnPush, SCSS, strict TypeScript), Angular Material, and Mercury design system tokens.

## Code Structure

The frontend architecture follows a domain-driven modular layout:

- `src/styles.scss`: Global design system tokens (colors, typography, spacing, radius, shadows per Mercury `DESIGN.md`), Angular Material theme alignment, accessible focus rings, and reduced-motion overrides.
- `src/app/core`: Core application infrastructure, singleton services, interceptors, authentication guards, and HTTP clients.
- `src/app/shared`: Reusable UI components, pipes, and directives:
  - `components/page-header`: Standardized section header with title, subtitle, and eyebrow.
  - `components/stat-card`: Financial KPI block supporting tabular numbers and trends.
  - `components/empty-state`: Accessible fallback for lists with empty data.
  - `components/loading-skeleton`: Shimmer placeholder for cards, tables, and lines.
  - `components/error-state`: Error banner with message and retry event emitter.
  - `components/status-chip`: Accessible color-coded account status indicator (ACTIVE/FROZEN/CLOSED/PENDING).
  - `components/confirm-dialog`: Material modal dialog with focus trap and busy spinner.
  - `components/money` & `pipes/money.pipe`: INR currency formatting with `en-IN` grouping and tabular numerals.
  - `pipes/masked-account.pipe`: Account privacy masking displaying only terminal 4 digits.
- `src/app/layout`: Responsive application shells:
  - `customer-shell`: Sidenav layout with route prefix `/app` (Dashboard, Accounts, Payments, History, Statements, Profile).
  - `admin-shell`: Operational backoffice layout with route prefix `/admin` (Dashboard, Customers, Accounts, Transactions, Interest, Audit, Reconciliation).
  - Both shells feature responsive permanent sidebars on desktop (≥900px) and collapsible touch-friendly drawers on mobile (≤900px and 390px).
- `src/app/features`: Domain feature modules:
  - `auth`: Sign in (`/login`) and customer registration (`/register`).
  - `customer`: Customer portal pages (`/app/**`).
  - `admin`: Administrative console pages (`/admin/**`).
  - `not-found`: Accessible 404 wildcard route.

## Development

```bash
# Start development server on port 4200 (proxies /api to http://localhost:8080)
npm start

# Production build (budgets strictly enforced)
npm run build

# Unit tests in single-run mode via Vitest
npm test
```
