# API Documentation

Base URL: `http://localhost:3000` (or your deployed URL)

## 1. Health Check
`GET /api/health`

Returns database connectivity and record counts (`services`, `providers`, `leads`).

---

## 2. List Services & Allocation Rules
`GET /api/services`

Returns all 3 services along with their mandatory providers, pool providers, and current persisted `rotationCursor`.

---

## 3. Submit Customer Enquiry & Distribute Lead
`POST /api/enquiries`

### Request Body
```json
{
  "customerName": "Aarav Sharma",
  "mobileNumber": "9999999999",
  "city": "Bengaluru",
  "serviceType": "Service 1",
  "description": "Need complete electrical inspection for 3BHK apartment."
}
```
Omitting `serviceType` or passing an empty string selects Service 1. `serviceType` accepts `"Service 1"`, `"Service 2"`, `"Service 3"`, or `"SERVICE_1"`, `"SERVICE_2"`, `"SERVICE_3"`.

### Responses
- `201 Created`: Lead persisted and distributed to 3 providers (`ALLOCATED`), or preserved as `PENDING_ALLOCATION` with `pendingReason` if mandatory/pool eligibility rules cannot be satisfied.
- `400 Bad Request`: Validation errors (`fieldErrors`).
- `409 Conflict`: Duplicate enquiry — same normalized mobile number already submitted for the same service (`code: "DUPLICATE_ENQUIRY"`). Same mobile number for a *different* service succeeds.

---

## 4. Provider Dashboard Query
`GET /api/dashboard?search=&service=ALL&pages=PROVIDER_1:1&pageSize=5`

Guests see masked details and can search by city. Unlock test tools to see customer details and search by name, mobile or description. `pages` accepts comma-separated provider codes and page numbers such as `PROVIDER_1:2,PROVIDER_4:3`. Page sizes range from 1 to 25.

Returns summary counters and all 8 providers with their services offered, monthly quota, total leads received, remaining quota, and paginated leads.

---

## 5. Real-Time Dashboard Updates (SSE)
`GET /api/dashboard/stream`

Server-Sent Events stream emitting:
- `event: connected` with initial `system_events` cursor
- `event: update` whenever leads, quotas, notifications, payments, or provider states change

---

## 6. Initiate Subscription Payment
`POST /api/subscribe`

### Request Body
```json
{
  "providerId": "PROVIDER_1",
  "amountInr": 999
}
```
The amount is fixed at INR 999. Creates a `PENDING` payment record (`201 Created`) with a generated `orderId`. **Does not** activate the subscription or reset the monthly quota.

---

## 7. Payment Gateway Webhook
`POST /api/webhook/payment-success`

### Headers
- `Content-Type: application/json`
- `x-webhook-signature`: Hex HMAC-SHA256 digest of the raw request body using `WEBHOOK_SECRET`

### Request Body
```json
{
  "eventId": "evt_123456",
  "eventType": "payment.succeeded",
  "orderId": "ord_abcdef123456"
}
```
Supports `eventType: "payment.succeeded"` or `"payment.failed"`.

### Responses
- `200 OK`: Verified event processed (`PROCESSED` activates provider subscription & resets monthly quota to `10` once; `FAILED_PAYMENT` records failure without resetting quota).
- `401 Unauthorized`: Invalid or missing HMAC-SHA256 signature (`REJECTED_INVALID_SIGNATURE`).
- `409 Conflict`: Duplicate `eventId` or already-finalized payment (`REJECTED_DUPLICATE`).

---

## 8. Protected Evaluator Test-Tools APIs
Except for session management, all `/api/test-tools/*` routes require authentication via `POST /api/test-tools/auth` (which sets an `HttpOnly` HMAC-signed session cookie) or the `x-test-tools-key` header. Unauthenticated requests receive `401 Unauthorized`.

- `POST /api/test-tools/auth` — Verify `accessKey` and issue `HttpOnly` session cookie
- `GET /api/test-tools/overview` — Provider quotas, pending allocations, failed notifications, payments, and webhook audit history
- `POST /api/test-tools/generate-lead` — Generate 1, 10, or 20 concurrent leads with optional notification failure / duplicate tests
- `POST /api/test-tools/simulate-webhook` — Server-side signed simulator (`success`, `failed`, `duplicate`, `invalid_signature`)
- `PATCH /api/test-tools/provider-state` — Toggle provider `isActive` or `usedQuota` for testing edge cases
- `POST /api/test-tools/retry-allocations` — Retry `PENDING_ALLOCATION` leads safely
- `POST /api/test-tools/retry-notifications` — Retry `FAILED` email notifications without creating duplicate assignments

## 9. Test requests

After unlocking, use the same browser session or pass the private key in the `x-test-tools-key` header. Keep this header server-side in automated tests.

| Endpoint under `/api/test-tools` | Example JSON body |
| --- | --- |
| POST /auth | `{"accessKey":"<private key>"}` |
| POST /generate-lead | `{"count":20,"serviceType":"MIXED","includeDuplicate":true,"simulateNotificationFailure":false}` |
| POST /simulate-webhook | `{"mode":"duplicate","providerCode":"PROVIDER_1"}` |
| PATCH /provider-state | `{"providerId":"PROVIDER_4","isActive":false}` |
| POST /retry-allocations | `{"leadId":"<id>"}` or `{}` for all |
| POST /retry-notifications | `{"notificationId":"<id>"}` or `{}` for all |

The simulator returns the inner callback status as `webhookStatus`. Duplicate mode replays the selected provider's latest successful payment. Other modes use that provider's newest pending order or create one. GET /auth reports the session state. DELETE /auth signs out. Authenticated GET /api/enquiries returns the most recent enquiries.
