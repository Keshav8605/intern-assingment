# Database and reliability

The Next.js App Router serves React views and Node.js route handlers. Prisma maps the entities to PostgreSQL. Schema constraints live in [the migration](../prisma/migrations/0001_init/migration.sql).

## Allocation transaction

1. Normalize phone formatting, including common Indian prefixes. Insert the lead under a unique (mobile number, service) constraint. Even when requests race, PostgreSQL accepts one pair. A conflict becomes HTTP 409.
2. Lock the service with `FOR NO KEY UPDATE`. This serializes changes to its rotation cursor while allowing the foreign key checks from simultaneous lead inserts. Taking a stronger update lock after the insert can deadlock when transactions each hold a key-share lock.
3. Read mandatory and pool membership from provider_services. Lock candidate providers by ascending code across every service. Service 3 overlaps both other pools, so independent service locks alone would leave shared quota exposed.
4. Under those locks, clear prior-month usage once at the UTC month boundary. Reads treat expired quota as fresh before the first write. Keep inactive, unsubscribed and full providers out of the pool. If a mandatory provider fails eligibility or the pool is too small, record the pending reason without advancing rotation.
5. Scan the ordered pool once from the stored cursor, skipping ineligible providers. Advance past the last selection. A guarded bulk update must increment three rows. The quota check, unique (lead, provider) constraint and unique notification per assignment backstop the transaction. Any unexpected failure rolls back every write.
6. Commit assignments, email outbox rows, the service cursor, allocation status and a change event together. The preview reuses the selector on an unlocked snapshot. A concurrent request can change the final recipients.

Retries lock the pending lead and recheck its status before allocating. An evaluator can retry one lead or process the backlog oldest first. Pending work requires an explicit retry after capacity returns.

## Delivery and live updates

Email dispatch begins after commit. Each worker conditionally claims a pending or failed log using its attempt count. A two-minute lease lets another worker recover a stalled attempt. The final write checks the attempt number. Retrying never inserts another assignment. SMTP delivery is at-least-once if a process dies between sending and recording success. A real deployment should use a durable worker and a mail provider with idempotent submission.

Each dashboard snapshot uses repeatable read. A partitioned SQL window supplies independent page bounds and totals in one query for all providers. The API masks customer names, mobile numbers and descriptions for visitors. Public search is limited to city. The signed evaluator session unlocks the full shared test dashboard.

The event stream checks PostgreSQL every 1.2 seconds and sends event identifiers and types only. The browser fetches a fresh snapshot on updates, focus and reconnect, with a 15-second fallback in visible tabs. Short streams reconnect before the hosting timeout. Snapshot reconciliation covers missed or out-of-order commits.

## Payment state

The subscription endpoint creates a pending INR 999 order. The callback verifies HMAC-SHA256 over the raw JSON with a timing-safe comparison. An invalid signature leaves the payment untouched and records an audit outcome without trusting the submitted JSON.

The transaction locks the payment, checks both identifiers when supplied, then claims the event ID using a unique insert with conflict skipping. This keeps the transaction usable for recording a rejected replay. A different event ID cannot reprocess a terminal payment. Success updates the payment, quota and subscription together. Failure closes the payment without changing provider eligibility. A database check bounds each payment's reset counter to zero or one.

## Deployment boundary

This is a shared evaluation demo. Use fictional customer data. The signed evaluator cookie expires after 12 hours. An evaluator can simulate payment, change provider eligibility and inspect all leads. A public commercial service would also need per-provider identities, request throttling, retention controls, a real billing integration and a scheduled notification worker.
