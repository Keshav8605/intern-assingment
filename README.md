# Prowider

[Live demo](https://intern-assingment.vercel.app) · [Request a service](https://intern-assingment.vercel.app/request-service) · [Dashboard](https://intern-assingment.vercel.app/dashboard) · [Test tools](https://intern-assingment.vercel.app/test-tools)

Prowider routes an enquiry to exactly three eligible providers. If it cannot satisfy every rule, it saves the enquiry with a reason and leaves all three slots unassigned. Preview the next match for any service on the home page without consuming capacity.

![Prowider routing preview and provider capacity](docs/preview.png)

## Try it in two tabs

Use synthetic customer details. The hosted demo shares one database between visitors. The evaluator key is distributed privately.

1. Unlock **Test tools** with the private key, then open **Full dashboard**. Visitors without the key see masked contacts, city search and aggregate counts. Unlocking adds full names, numbers, descriptions and search across those fields.
2. In another tab, request Service 1. Return to the dashboard and search by mobile. The same enquiry appears under three providers, including Provider 1, without a manual refresh. If a provider is unavailable, check pending allocations.
3. Submit the same number for Service 1 again, then for Service 2. Expect a conflict on the repeat and a new enquiry for Service 2.
4. Generate 20 simultaneous leads in Test tools. On an unused Service 1 quota, 10 allocate and 10 wait for Provider 1. With existing usage, fewer can allocate. Expand **Response details** to inspect the individual decisions.
5. Initiate payment for Provider 1, simulate success, then replay the event. The history should show one reset and an HTTP 409 replay. Retry pending allocations. A failed payment and a bad signature leave quota unchanged.
6. With capacity available, enable simulated email failure and generate one lead. Retry notifications and check that the lead count stays fixed.

## Rules and assumptions

| Service | Mandatory | Rotation pool | Slots from pool |
| --- | --- | --- | --- |
| 1 | 1 | 2, 3, 4 | 2 |
| 2 | 5 | 6, 7, 8 | 2 |
| 3 | 1, 4 | 2, 3, 5, 6, 7, 8 | 1 |

- The form works without an explicit service selection. Service 1 is preselected and shown. Blank or omitted API values follow the same rule. Unknown values fail validation.
- Every provider shares ten monthly slots across their services. A verified renewal starts a fresh allowance even within the same UTC month. A manual deactivation stays in force until explicitly reversed.
- Subscription payments and email delivery are simulated. Set SMTP variables and replace the seeded provider email addresses to use real mail. The payment simulator is intended for this evaluation environment only.

## Run locally

Use Node.js 22.17+ and npm, with PostgreSQL 16 or Docker Compose. From the project root in a fresh checkout:

```sh
npm ci
node scripts/setup.mjs
docker compose up -d --wait postgres
npm run db:migrate:deploy
npm run db:seed
npm run dev
```

Open [localhost:3000](http://localhost:3000). The setup script creates a private `.env` with random keys and refuses to overwrite an existing file. Read `TEST_TOOLS_ACCESS_KEY` there. For an existing PostgreSQL server, set `DATABASE_URL` and skip Compose. Seeding upserts the three services, eight providers and sixteen rules while preserving quotas, rotation and existing enquiries.

## Verify

```sh
npm run check
npm run build
npm start
```

For the real database suite set `TEST_DATABASE_URL` to a dedicated PostgreSQL test instance with schema creation privileges. Run `npm run test:db`. The runner migrates a new randomly named schema, runs concurrency and recovery checks, then drops only that schema. GitHub Actions runs these tests on PostgreSQL 16 with each push and pull request.

## Deploy to Vercel and Neon

1. Create a PostgreSQL database in Neon. Use the same region for compute and data. This project targets Singapore (`sin1`).
2. Import the repository into Vercel as Next.js. Configure production-only secrets below. Generate independent keys, for example with `node scripts/setup.mjs` in a fresh checkout. Never publish an evaluator key in a repository.
3. Deploy. The production build runs migrations and idempotent seed operations using the direct connection before building Next.js. Preview builds skip those writes. Use a separate database and secrets for any preview deployments.
4. Check [database health](https://intern-assingment.vercel.app/api/health), then test the two-tab workflow.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Pooled PostgreSQL connection with TLS for runtime requests |
| `DIRECT_URL` | Direct connection for migrations and seeding, falls back to DATABASE_URL |
| `WEBHOOK_SECRET` | Random shared secret of at least 32 characters |
| `SESSION_SIGNING_SECRET` | Separate random secret of at least 32 characters |
| `TEST_TOOLS_ACCESS_KEY` | Private evaluator key of at least 16 characters |

[API examples](docs/API.md) · [Database, concurrency and recovery](docs/ARCHITECTURE.md) · [PostgreSQL regression tests](tests/postgres.ts)
