# Tickordo

[![Backend CI](https://github.com/pitercoding/tickordo/actions/workflows/backend-ci.yml/badge.svg)](https://github.com/pitercoding/tickordo/actions/workflows/backend-ci.yml)
[![Frontend CI](https://github.com/pitercoding/tickordo/actions/workflows/frontend-ci.yml/badge.svg)](https://github.com/pitercoding/tickordo/actions/workflows/frontend-ci.yml)
[![Docker CI](https://github.com/pitercoding/tickordo/actions/workflows/docker-ci.yml/badge.svg)](https://github.com/pitercoding/tickordo/actions/workflows/docker-ci.yml)
![Go](https://img.shields.io/badge/Go-1.26-00ADD8?logo=go&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Tickordo** is a support ticket triage application built with **Go**, **Next.js**, and **PostgreSQL**. On request, an OpenAI model suggests a ticket's category, priority, sentiment, responsible team, summary, and next action, so an agent can see what to handle first. The suggestions assist people; they do not replace them.

> **Portfolio project.** The public demo has **no authentication**, contains **fictional data only**, and is not a production-ready support platform.

| | |
| --- | --- |
| **Live demo** | [tickordo.vercel.app](https://tickordo.vercel.app/) |
| **API documentation** | [tickordo-backend.onrender.com/docs](https://tickordo-backend.onrender.com/docs) |

The API runs on Render's free tier, so the first request after a quiet period can take a while.

![Dashboard with counters for open, in progress, high priority and AI analyzed tickets above cards for the tickets that need attention](docs/screenshots/dashboard.png)

## Features

- **Triage-oriented list**: unresolved tickets first, from critical to not analyzed, with colored priority and status.
- **Search, filters, sorting and pagination** handled by the API and kept in the page URL, so a view can be reloaded or shared.
- **AI triage with history**: every analysis is stored, and the latest one drives the ticket's category and priority.
- **Dashboard**: ticket counters and up to five unresolved critical or high priority tickets.
- **Ticket creation and status changes** (`open`, `in_progress`, `resolved`), validated by the API and the database.
- Responsive layout, labeled keyboard-accessible controls, and loading, empty and error states.

| Ticket list | Ticket details |
| --- | --- |
| ![Ticket list with status quick filters, priority and category filters, and tickets marked by priority](docs/screenshots/ticket-list.png) | ![Ticket page with the description and AI triage next to the status, triage properties and dates](docs/screenshots/ticket-details.png) |

## Tech stack

| Area | Technology |
| --- | --- |
| Frontend | Next.js 16 (App Router, Server Components), React 19, TypeScript 5, Tailwind CSS 4 |
| Backend | Go 1.26, standard library `net/http` and `log/slog`, [pgx](https://github.com/jackc/pgx) v5 |
| Database | PostgreSQL 18, SQL migrations with [golang-migrate](https://github.com/golang-migrate/migrate) |
| AI | OpenAI Responses API with structured output ([openai-go](https://github.com/openai/openai-go)) |
| Testing and quality | Go `testing`, Vitest, Testing Library, golangci-lint, govulncheck, ESLint |
| Infrastructure | Docker Compose, GitHub Actions, Dependabot, Vercel, Render, Neon |

## Architecture

```text
  Browser ───────────▶  Next.js frontend (Vercel)
     │                          │  server-side reads
     │  create, status,         ▼
     └──── triage ─────▶  Go REST API (Render)  ───────▶  OpenAI API
                                │
                                ▼
                          PostgreSQL (Neon)
```

Server Components read the dashboard, ticket list and ticket pages from the API. Interactive actions call the API from the browser, which is why it allows a single CORS origin. Only the API talks to the database and to OpenAI.

The backend is layered, and services depend on small interfaces so most tests run without a database or OpenAI:

```text
backend/
├── api/                 # OpenAPI specification and Swagger UI
├── cmd/api/             # Entry point and graceful shutdown
└── internal/
    ├── handlers/        # HTTP input, errors and responses
    ├── services/        # Use cases, AI concurrency and quota limits
    ├── repositories/    # SQL queries
    ├── ai/              # OpenAI client, prompt and response validation
    ├── middleware/      # Request log, recovery, CORS, rate limiting
    └── ...              # config, database, logging, models, ratelimit, routes
frontend/                # app/ (pages), components/, lib/
migrations/              # Versioned up/down SQL files
```

## Getting started

### Run everything with Docker

Requires Docker with Docker Compose.

```bash
git clone https://github.com/pitercoding/tickordo.git
cd tickordo
cp .env.example .env    # set OPENAI_API_KEY to use AI triage
docker compose up -d --build
```

This starts PostgreSQL, applies the migrations, and serves the application on `http://localhost:3000` and the API on `http://localhost:8080` (documentation at `/docs`). Stop it with `docker compose down`; the data is kept in a volume.

The API needs a non-empty `OPENAI_API_KEY` to start. With the placeholder value everything works except AI triage, and with a real key every triage is a billed request.

### Run the code on the host

Requires Go 1.26.12 or later, Node.js 22, and Docker for the database. Stop the full stack first, since it uses the same ports.

```bash
docker compose up -d postgres     # PostgreSQL on host port 5433
docker compose run --rm migrate   # apply the migrations

cd backend && go run ./cmd/api    # http://localhost:8080
```

In another terminal:

```bash
cd frontend
npm install
npm run dev                       # http://localhost:3000
```

## Configuration

The API reads the root `.env`, and the host environment takes the same variables. Invalid values stop it at startup.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | required | PostgreSQL connection string |
| `OPENAI_API_KEY` | required | OpenAI key used for triage |
| `PORT` | `8080` | HTTP port |
| `CORS_ALLOWED_ORIGIN` | `http://localhost:3000` | Origin allowed to call the API from a browser |
| `OPENAI_MODEL` | `gpt-5.6` | Model used for triage |
| `OPENAI_REASONING_EFFORT` | model default | `none`, `minimal`, `low`, `medium`, `high`, `xhigh` or `max` |
| `RATE_LIMIT_TICKETS_REQUESTS` / `_WINDOW` | `20` / `10m` | Ticket creations per client IP |
| `RATE_LIMIT_TRIAGE_REQUESTS` / `_WINDOW` | `5` / `10m` | Triage requests per client IP |
| `TRIAGE_GLOBAL_LIMIT` / `_WINDOW` | `100` / `24h` | Triages across all clients |
| `TRIAGE_MAX_CONCURRENT` | `3` | Triages running at the same time |
| `TRUSTED_PROXY_CIDRS` | empty | Proxies whose `X-Forwarded-For` is trusted |

The frontend uses `NEXT_PUBLIC_API_URL`, the API address seen by the browser. It is read at build time, required for production builds, and defaults to `http://localhost:8080` in development. `API_INTERNAL_URL` optionally gives the Next.js server a different address, as Docker Compose does.

## API

The full contract is in [`backend/api/openapi.yaml`](backend/api/openapi.yaml), served with Swagger UI at `/docs`. Errors use `{"error": "message"}`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/tickets` | A page of tickets |
| `POST` | `/tickets` | Create a ticket (rate limited) |
| `GET` | `/tickets/categories` | Categories in use |
| `GET` | `/tickets/{id}` | One ticket |
| `PATCH` | `/tickets/{id}` | Change the status |
| `POST` | `/tickets/{id}/triage` | Run and store an AI triage (rate limited) |
| `GET` | `/tickets/{id}/triage` | Latest triage |
| `GET` | `/tickets/{id}/triages` | Triage history |
| `GET` | `/dashboard/stats` | Ticket counters |
| `GET` | `/dashboard/needs-attention` | Most urgent unresolved tickets |
| `GET` | `/health` | Liveness check |

`GET /tickets` accepts `page`, `limit` (default 10, maximum 50), `sort` (`priority` by default, `newest`, `oldest`, `title-asc`, `title-desc`), `status`, `priority`, `category`, and `q` (case-insensitive title search).

## Testing

```bash
cd backend
go test ./...
go vet ./...
```

Repository integration tests need a disposable database named `tickordo_test` and are skipped without `TEST_DATABASE_URL`. They **drop and recreate its schema**, and refuse to run against a database with any other name.

```bash
docker exec tickordo-postgres createdb -U tickordo tickordo_test
cd backend
TEST_DATABASE_URL='postgres://tickordo:tickordo@localhost:5433/tickordo_test?sslmode=disable' \
  go test -count=1 ./...
```

```bash
cd frontend
npm test
npm run lint
npx tsc --noEmit
npm run build    # requires NEXT_PUBLIC_API_URL
```

No test calls the real OpenAI API.

## Continuous integration

Every pull request to `main` runs three workflows:

- **Backend**: tests with the race detector and PostgreSQL, `go vet`, golangci-lint, govulncheck, build.
- **Frontend**: production dependency audit, tests, ESLint, type check, build.
- **Docker**: builds the Compose images.

Dependabot proposes weekly dependency updates. CI does not deploy or run migrations.

## Deployment

The frontend runs on Vercel, the API on Render, and the database on Neon, configured in each platform's dashboard. The Dockerfiles are for local use.

Production migrations are a deliberate manual step, using the migration image with `DATABASE_URL` from the local shell:

```bash
docker build -f docker/migrate.Dockerfile -t tickordo-migrate .
docker run --rm -e DATABASE_URL tickordo-migrate version    # then: up
```

On Neon, use the direct connection string (without `-pooler`) with `sslmode=require` and without `channel_binding`.

## Security and safeguards

- **Input**: size-limited JSON that rejects unknown fields, validated lengths and IDs, parameterized queries.
- **AI cost**: per-IP rate limits, a global quota, a concurrency cap, an output token limit, a timeout, and at most one retry.
- **AI output**: a strict JSON schema, validated again by the API before it is stored.
- **Data**: requests are sent to OpenAI with `store: false`, and logs hold token counts, never ticket content.
- **Operations**: structured JSON logs with a request ID (`X-Request-ID`), panic recovery, server timeouts, graceful shutdown.

## Known limitations

- No authentication or user accounts: anyone can read and change the demo data.
- Rate limits and quotas are kept in memory, per process, and reset on restart.
- Tickets cannot be edited or deleted; only their status changes.
- Search covers titles only.
- AI results can be wrong or differ between runs, and the confidence score is reported by the model, not calibrated.
- The health check does not query the database, and there are no end-to-end tests.

## License

This project is licensed under the **MIT License**.

## Author

**Piter Gomes** — Computer Science Student & Full-Stack Developer

[Email](mailto:piterg.bio@gmail.com) | [LinkedIn](https://www.linkedin.com/in/piter-gomes-4a39281a1/) | [GitHub](https://github.com/pitercoding) | [Portfolio](https://portfolio-pitergomes.vercel.app/)
