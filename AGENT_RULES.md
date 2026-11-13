# CoreBank — Autonomous Engineering Rules and Operating Guidelines

This document establishes the mandatory operating contracts, architectural constraints, safety boundaries, and execution protocols for Antigravity and any contributing agent or engineer working on CoreBank.

---

## 1. Roles & Decision Authority

- **Implementation Responsibility:** Antigravity operates fully autonomously on routine implementation, dependency resolution, migrations, builds, and test remediation.
- **Architectural Authority:** All system architectures, domain boundaries, and structural decisions reside strictly in [ARCHITECTURE.md](ARCHITECTURE.md) and [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md).
- **Change Control:** Never modify previously verified database schemas, migrations, or published REST API contracts from earlier modules without an explicit **Change Request** logged under `Change Requests` in [PROJECT_STATUS.md](PROJECT_STATUS.md), accompanied by an ADR in `TECHNICAL_DECISIONS.md`. When a change request is required, stop and report before executing disruptive modifications.

---

## 2. Locked Stack

The technology stack is strictly locked. No additional libraries, starters, or frameworks may be introduced without an explicit justification entry added to [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md).

- **Backend Platform:** Java 21 LTS, Spring Boot 3.4.x, Apache Maven (via Maven Wrapper `mvnw`).
- **Persistence & Migration:** Spring Data JPA, Hibernate, Flyway (`flyway-core`, `flyway-database-postgresql`), Native PostgreSQL (v16+ / v18).
- **Security & Validation:** Spring Security (stateless, JWT authentication, RBAC), Spring Boot Starter Validation (`jakarta.validation`).
- **Observability & Docs:** Spring Boot Starter Actuator, Springdoc OpenAPI UI (`springdoc-openapi-starter-webmvc-ui`).
- **Testing:** JUnit 5, AssertJ, Spring Boot Test (`@SpringBootTest`, `TestRestTemplate`), Spring Security Test, Mockito. Real database testing against native `corebank_test` (no in-memory H2, no mocks for financial flows).
- **Frontend Platform:** Angular (latest stable, standalone components, strict TypeScript, SCSS, client-side routing, no SSR).
- **UI & State:** Angular Material, RxJS, Reactive Forms.
- **Code Style:** Plain Java records, immutable data models, no Lombok.

---

## 3. Core Financial Engineering Rules

1. **Precision & Money Representation:**
   - All monetary amounts must be stored as `NUMERIC(19, 2)` in PostgreSQL and represented as `java.math.BigDecimal` with scale 2 and `RoundingMode.HALF_EVEN` (Banker's Rounding) in Java.
   - Floating-point types (`float`, `double`, `Float`, `Double`) are strictly prohibited in financial logic, database columns, and DTOs.
2. **Immutable Double-Entry Ledger:**
   - Financial ledger entries are strictly append-only and immutable.
   - Updates (`UPDATE`) or deletions (`DELETE`) on historical ledger entries are prohibited by both database privileges and application design.
   - Any correction, reversal, or cancellation must be executed via balanced compensating journal entries.
3. **Transaction Isolation & Concurrency Control:**
   - Every financial operation (deposit, withdrawal, transfer, fee, interest accrual) must execute within a single `@Transactional` database boundary.
   - Concurrency conflicts and deadlocks must be prevented using pessimistic write locks (`PESSIMISTIC_WRITE`) acquired in ascending account ID order (`ORDER BY id ASC`).
   - All balance validations and limit checks must occur **after** locks are acquired inside the transaction.
   - Every transaction requires an `idempotency_key` (UUID) to guarantee idempotent execution.
4. **Database Migrations:**
   - Schema evolutions must only occur via forward-only Flyway SQL migrations (`V<version>__<description>.sql`).
   - Never alter or delete a previously applied and verified migration script.
5. **Validation & Authorization:**
   - All inputs must be rigorously validated on the backend via Jakarta Bean Validation.
   - Resource ownership must be verified in the service layer against the authenticated principal. Return HTTP 404 (Not Found) rather than HTTP 403 when accessing another tenant's or customer's resource to prevent resource enumeration.
6. **Error Handling & Observability:**
   - Responses must use a centralized JSON error envelope (`status`, `error`, `message`, `correlationId`).
   - Stack traces, internal exception class names, and query fragments must never be exposed to clients or in logs.
   - No exceptions may be silently swallowed; log with structured context and correlation IDs.
7. **Testing Floor (Non-Negotiable Regression Suite):**
   - The test suite must never omit or disable any of the following integration tests:
     1. Successful deposit and withdrawal.
     2. Failed withdrawal due to insufficient funds.
     3. Successful account-to-account transfer.
     4. Failed transfer due to invalid, closed, or frozen accounts.
     5. Duplicate transaction rejection via idempotency key.
     6. Concurrent withdrawals from the same account.
     7. Concurrent transfers between overlapping accounts.
     8. Complete database rollback on mid-flight failure.
     9. Unauthorized customer access rejection.
     10. Admin-only endpoint protection and privilege enforcement.
     11. Duplicate interest run prevention.
     12. Closure of account with remaining balance rejection.
     13. Ledger reconciliation invariant validation (sum of debits == sum of credits).
     14. Randomized invariant test under load.

---

## 4. Hardware & Runtime Constraints

CoreBank is optimized to run reliably on resource-constrained host hardware (Windows 10/11, 8 GB RAM, Core i3):

- **JVM Memory Cap:** Backend Maven and JVM executions must set `MAVEN_OPTS=-Xmx768m`.
- **Node Memory Cap:** Node.js processes must set `NODE_OPTIONS=--max-old-space-size=2048`.
- **Process Concurrency:** Run only **one heavy process at a time** (e.g. Maven compile/test or Angular build). Never run parallel builds.
- **Service Cleanup:** Always stop dev servers, test runners, and proxy processes when a module verification completes. No orphaned background daemons.
- **No Containerization:** Docker is not used locally; native Windows services and processes only.

---

## 5. Tooling Guidelines

- **Context7:** Query documentation via Context7 MCP to confirm stable versions, API signatures, and configuration syntax before adopting or updating dependencies.
- **DESIGN.md, Taste Skill, & Vercel Guidelines:** For UI components (M0 home baseline and M8 complete UI), strictly follow the design tokens in `DESIGN.md` (colors, fonts, radius, cards), apply the clean aesthetic principles from the Taste Skill, and adhere to Vercel accessibility, focus state, and semantic HTML standards.
- **Playwright CLI:** Use pre-installed browser automation (`@playwright/cli`) for smoke testing UI screens and critical flows. Do not download extra browser binaries; fall back to Karma/Jasmine unit tests if headless browser execution is unavailable.
- **CodeRabbit:** Run automated code reviews on module diffs to inspect for security risks, leaked secrets, architectural violations, or resource leaks. Remediate all genuine issues before committing.

---

## 6. Safety Protocol

Work autonomously on all routine tasks. Stop and request explicit user confirmation **ONLY** for the following high-risk safety boundaries:

1. Deleting files or directories outside the project root (`C:\Incedo Project\CoreBank`), or recursively deleting source directories (`src/`).
2. Dropping or resetting any database other than `corebank_test` (e.g., never drop `corebank_dev` or system databases).
3. Running `git push`, `git push --force`, hard resets (`git reset --hard`), or rewriting git history.
4. Invoking AWS CLI commands, `terraform apply`, `terraform destroy`, or any cloud action capable of incurring financial cost.
5. Piping uninspected remote web downloads directly into a shell interpreter (`curl ... | sh` or `iex`).
6. Altering Windows system PATH, registry keys, or Windows system services.
7. Installing system-wide global packages or modifying host system configuration.
8. Reading credentials or files outside the project tree (e.g. `~/.aws`, `~/.ssh`).
9. Printing or logging cleartext secrets, passwords, or private keys.

---

## 7. Working Protocol

For each milestone/module:
1. **Inspect:** Examine `PROJECT_STATUS.md`, `TECHNICAL_DECISIONS.md`, relevant documentation, git status, and existing codebase.
2. **Plan:** Record a concise implementation plan in `PROJECT_STATUS.md`.
3. **Implement:** Write complete, production-ready code with no placeholders, dummy implementations, or `TODO` shortcuts.
4. **Verify & Remediate:** Build and run tests. If an issue occurs, diagnose and fix it. If 4 consecutive attempts on the same root cause fail, stop and report the blocker succinctly.
5. **Full Regression:** Run end-to-end regression tests against real PostgreSQL (`corebank_test`). Start servers, exercise real endpoints/UI, verify headers, and shut down servers.
6. **Documentation & Learning Guide:** Update `PROJECT_STATUS.md` (mark verified), `TECHNICAL_DECISIONS.md` (add ADRs if needed), and append the module section to `LEARNING_GUIDE.md` (explaining concepts in clear, beginner-accessible language).
7. **Commit & Tag (Commits Rule):** Follow Conventional Commits `type(scope): imperative summary` (allowed types: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `ci`; allowed scopes: `auth`, `accounts`, `ledger`, `statements`, `interest`, `admin`, `db`, `ui`, `infra`, `docs`). Do not include module IDs in commit messages. Tags stay `module-<ID>-verified`. Split into 2-3 logical commits when areas differ. Never push to remote.
8. **Never Autostart Next Module:** Stop and await user instruction after completing the current module.

---

## 8. Honesty & Integrity Contract

- Never report or claim that a test, build, or endpoint passed unless it has been explicitly executed and verified within the current session.
- If an edge case or non-critical issue cannot be fully resolved, document it transparently under `Known issues` in `PROJECT_STATUS.md`.

---

## 9. Final Completion Reply Format

When a module is completed, output **EXACTLY** the following format and nothing else:

```text
Module <ID> – <Name> COMPLETELY EXECUTED.

* [implemented]
* [configurations/integrations]
* [build and test verification]
```

If blocked under the Safety rules or 4-attempt limit, reply with only one or two lines stating the specific blocker.

