# CoreBank

A production-grade, highly resilient core banking modular monolith built with Java 21, Spring Boot 3.x, PostgreSQL, and Angular.

## Overview

CoreBank implements double-entry immutable ledger accounting, multi-currency isolation (primary INR), strict ACID transactions with pessimistic locking, and least-privilege security controls designed for mission-critical financial workloads.

## Project Structure

```text
CoreBank/
├── backend/                  # Spring Boot 3.x backend application
├── frontend/                 # Angular standalone frontend application
├── database/                 # Migrations and database schema management
├── infrastructure/           # Cloud and local environment provisioning
├── scripts/                  # Automation scripts for database setup, test, and run
├── docs/                     # Architectural guides and playbooks
└── .github/workflows/        # Continuous integration workflows
```

## Documentation Index

- [AGENT_RULES.md](AGENT_RULES.md): Engineering standards, architectural rules, safety boundaries, and workflow protocols.
- [PROJECT_STATUS.md](PROJECT_STATUS.md): Milestone tracker (M0 through M13), verification records, and known issues.
- [ARCHITECTURE.md](ARCHITECTURE.md): System architecture, modular monolith design, transaction flows, and sequence diagrams.
- [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md): Architectural Decision Records (ADRs) detailing technology choices and rationales.
- [API_DOCUMENTATION.md](API_DOCUMENTATION.md): OpenAPI specification, endpoint contracts, and status endpoints.
- [DATABASE_DESIGN.md](DATABASE_DESIGN.md): PostgreSQL role architecture, database schema, and permission boundaries.
- [SECURITY_DOCUMENTATION.md](SECURITY_DOCUMENTATION.md): Security model, secrets management, CORS, and role privileges.
- [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md): Local environment setup, database provisioning, and run instructions.
- [LEARNING_GUIDE.md](LEARNING_GUIDE.md): Educational breakdown of banking concepts, flows, and implementation details.
- [DESIGN.md](DESIGN.md): Mercury fintech design system tokens, typography, and color palette.

## Getting Started

Refer to [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) for full instructions on provisioning PostgreSQL, setting up the backend, and running the frontend.

