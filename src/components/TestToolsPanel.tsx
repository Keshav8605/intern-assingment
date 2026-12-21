"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Zap,
} from "lucide-react";

interface OverviewData {
  providers: Array<{
    id: string;
    code: string;
    name: string;
    isActive: boolean;
    subscriptionStatus: "ACTIVE" | "INACTIVE" | "PAST_DUE";
    monthlyQuota: number;
    usedQuota: number;
    remainingQuota: number;
    totalLeadsReceived: number;
    services: Array<{ code: string; name: string; role: string }>;
  }>;
  services: Array<{
    id: string;
    code: string;
    name: string;
    rotationCursor: number;
  }>;
  pendingAllocations: Array<{
    id: string;
    customerName: string;
    mobileNumber: string;
    city: string;
    serviceCode: string;
    serviceName: string;
    pendingReason: string | null;
    createdAt: string;
  }>;
  failedNotifications: Array<{
    id: string;
    leadId: string;
    providerName: string;
    customerName: string;
    serviceName: string;
    recipient: string;
    status: string;
    attempts: number;
    lastError: string | null;
  }>;
  recentPayments: Array<{
    id: string;
    orderId: string;
    providerCode: string;
    providerName: string;
    amountInr: number;
    status: string;
    quotaResetCount: number;
    failureReason: string | null;
    createdAt: string;
  }>;
  paymentEvents: Array<{
    id: string;
    eventId: string | null;
    eventType: string;
    outcome: string;
    signatureValid: boolean;
    orderId: string | null;
    providerName: string | null;
    message: string | null;
    createdAt: string;
  }>;
}

export function TestToolsPanel() {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [accessKeyInput, setAccessKeyInput] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [operationResult, setOperationResult] = useState<{
    title: string;
    ok: boolean;
    payload: unknown;
    message: string;
  } | null>(null);

  const [selectedService, setSelectedService] = useState<
    "SERVICE_1" | "SERVICE_2" | "SERVICE_3" | "MIXED"
  >("SERVICE_1");
  const [simulateNotificationFailure, setSimulateNotificationFailure] = useState(false);
  const [includeDuplicate, setIncludeDuplicate] = useState(false);
  const [selectedProviderCode, setSelectedProviderCode] = useState("PROVIDER_1");

  const loadOverview = useCallback(async () => {
    const res = await fetch("/api/test-tools/overview", { cache: "no-store" });
    if (res.status === 401) {
      setAuthorized(false);
      return;
    }
    if (res.ok) {
      const data = (await res.json()) as OverviewData;
      setOverview(data);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const res = await fetch("/api/test-tools/auth", { cache: "no-store" });
      const data = (await res.json()) as { authorized: boolean };
      setAuthorized(data.authorized);
      if (data.authorized) {
        await loadOverview();
      }
    })().catch(() => {
      setAuthorized(false);
      setAuthError("Could not connect. Please try again.");
    });
  }, [loadOverview]);

  async function handleUnlock(e: FormEvent) {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/test-tools/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessKey: accessKeyInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Invalid access key");
        return;
      }
      setAuthorized(true);
      setAccessKeyInput("");
      await loadOverview();
    } catch {
      setAuthError("Failed to verify access key");
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLock() {
    await fetch("/api/test-tools/auth", { method: "DELETE" });
    setAuthorized(false);
    setOverview(null);
    setOperationResult(null);
  }

  async function runAction(label: string, fn: () => Promise<Response>) {
    setBusyAction(label);
    try {
      const res = await fn();
      const payload = await res.json();
      if (res.status === 401) setAuthorized(false);
      const batch = payload.summary;
      const webhook = payload.webhookResponse;
      const ok =
        res.ok &&
        !batch?.errors &&
        (!webhook ||
          payload.webhookStatus ===
            (
              { success: 200, failed: 200, invalid_signature: 401, duplicate: 409 } as Record<
                string,
                number
              >
            )[payload.mode]);
      const message = batch
        ? `${batch.allocated} allocated · ${batch.pendingAllocation} pending · ${batch.duplicateRejected} duplicates rejected · ${batch.errors} errors · ${batch.durationMs} ms`
        : webhook
          ? `HTTP ${payload.webhookStatus} · ${webhook.outcome || webhook.error} · ${webhook.error || webhook.message || "Subscription active. Quota reset to 10."}`
          : payload.allocated !== undefined
            ? `${payload.allocated} allocated, ${payload.stillPending} still pending`
            : payload.sent !== undefined
              ? `${payload.sent} sent, ${payload.failed} failed`
              : payload.error ||
                payload.message ||
                "Provider updated. See the quota table for current availability.";
      setOperationResult({
        title: label,
        ok,
        message,
        payload,
      });
      await loadOverview();
    } catch (err) {
      setOperationResult({
        title: `${label} (Error)`,
        ok: false,
        message: "Could not complete the operation.",
        payload: { error: err instanceof Error ? err.message : "Unknown error" },
      });
    } finally {
      setBusyAction(null);
    }
  }

  if (authorized === null) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Checking test panel authorization...
      </div>
    );
  }

  if (!authorized) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <Lock className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Protected Testing Panel</h1>
            <p className="text-xs text-slate-500">
              Restricted to authorized evaluators to prevent public subscription activation.
            </p>
          </div>
        </div>

        <form onSubmit={handleUnlock} className="mt-6 space-y-4">
          <div>
            <label htmlFor="accessKey" className="block text-sm font-medium text-slate-700">
              Evaluator Access Key
            </label>
            <input
              id="accessKey"
              type="password"
              required
              value={accessKeyInput}
              onChange={(e) => setAccessKeyInput(e.target.value)}
              placeholder="Enter your access key"
              autoComplete="current-password"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              Use the private key shared with your evaluation invitation.
            </p>
          </div>

          {authError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {authError}
            </p>
          )}

          <button
            type="submit"
            disabled={authLoading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {authLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <KeyRound className="h-4 w-4" />
            )}
            Unlock Test Tools
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Evaluator tools</h1>
          <p className="text-xs text-slate-500">
            Test concurrent lead generation, quota limits, mandatory-provider rules, HMAC-signed
            webhooks, idempotency, and notification recovery directly from the browser.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/dashboard" className="text-xs font-semibold text-indigo-700 underline">
            Full dashboard
          </Link>
          <button
            type="button"
            onClick={() => loadOverview()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh State
          </button>
          <button
            type="button"
            onClick={handleLock}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Lock Panel
          </button>
        </div>
      </div>

      {/* Lead & Concurrency + Webhook Controls */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2">
            <Zap className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">
              1. Lead Generation &amp; Concurrency Simulator
            </h2>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-500">
                Target Service
              </label>
              <select
                value={selectedService}
                onChange={(e) =>
                  setSelectedService(e.target.value as "SERVICE_1" | "SERVICE_2" | "SERVICE_3" | "MIXED")
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="SERVICE_1">Service 1 (P1 + 2 of P2,P3,P4)</option>
                <option value="SERVICE_2">Service 2 (P5 + 2 of P6,P7,P8)</option>
                <option value="SERVICE_3">Service 3 (P1,P4 + 1 of Pool)</option>
                <option value="MIXED">Mixed Across Services 1, 2, 3</option>
              </select>
            </div>

            <div className="flex flex-col justify-end space-y-2 text-xs text-slate-700">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={simulateNotificationFailure}
                  onChange={(e) => setSimulateNotificationFailure(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Simulate Email Notification Failure
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={includeDuplicate}
                  onChange={(e) => setIncludeDuplicate(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Include Duplicate Mobile Pair (Batch)
              </label>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-1">
            {[
              { label: "Generate 1 Test Lead", count: 1 },
              { label: "Generate 10 Leads Simultaneously", count: 10 },
              { label: "Generate 20 Leads Simultaneously", count: 20 },
            ].map((btn) => (
              <button
                key={btn.count}
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction(btn.label, () =>
                    fetch("/api/test-tools/generate-lead", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        count: btn.count,
                        serviceType: selectedService,
                        simulateNotificationFailure,
                        includeDuplicate,
                      }),
                    }),
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {busyAction === btn.label && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {btn.label}
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900">
              2. Subscription &amp; Webhook Security Simulator
            </h2>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-slate-500">
              Target Provider
            </label>
            <select
              value={selectedProviderCode}
              onChange={(e) => setSelectedProviderCode(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {Array.from({ length: 8 }, (_, idx) => `PROVIDER_${idx + 1}`).map((code, idx) => (
                <option key={code} value={code}>
                  Provider {idx + 1}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runAction("Create Pending Payment Only", () =>
                  fetch("/api/subscribe", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ providerId: selectedProviderCode }),
                  }),
                )
              }
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Initiate Pending Payment (POST /api/subscribe)
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runAction("Simulate Successful Payment", () =>
                  fetch("/api/test-tools/simulate-webhook", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      mode: "success",
                      providerCode: selectedProviderCode,
                    }),
                  }),
                )
              }
              className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              Simulate Successful Payment
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runAction("Simulate Failed Payment", () =>
                  fetch("/api/test-tools/simulate-webhook", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      mode: "failed",
                      providerCode: selectedProviderCode,
                    }),
                  }),
                )
              }
              className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              Simulate Failed Payment
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runAction("Trigger Duplicate Webhook Event", () =>
                  fetch("/api/test-tools/simulate-webhook", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      mode: "duplicate",
                      providerCode: selectedProviderCode,
                    }),
                  }),
                )
              }
              className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
            >
              Trigger Duplicate Webhook Event
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runAction("Test Invalid Webhook Signature", () =>
                  fetch("/api/test-tools/simulate-webhook", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      mode: "invalid_signature",
                      providerCode: selectedProviderCode,
                    }),
                  }),
                )
              }
              className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-60"
            >
              Test Invalid Webhook Signature
            </button>
          </div>
        </section>
      </div>

      {/* Operation Result Display */}
      {operationResult && (
        <section
          className={`rounded-2xl border p-5 shadow-sm ${
            operationResult.ok
              ? "border-emerald-200 bg-emerald-50/40"
              : "border-amber-200 bg-amber-50/50"
          }`}
        >
          <div className="mb-2 flex items-center gap-2">
            {operationResult.ok ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-amber-700" />
            )}
            <h3 className="text-sm font-bold text-slate-900">{operationResult.title}</h3>
          </div>
          <p role="status" className="mb-3 text-sm font-medium">
            {operationResult.message}
          </p>
          <details>
            <summary className="mb-2 cursor-pointer text-xs text-slate-600">Response details</summary>
            <pre className="max-h-72 overflow-auto rounded-xl bg-slate-900 p-4 font-mono text-xs text-slate-100">
              {JSON.stringify(operationResult.payload, null, 2)}
            </pre>
          </details>
        </section>
      )}

      {/* Provider Quotas & State Controls */}
      {overview && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                3. Provider Quotas &amp; Eligibility Controls
              </h2>
              <p className="text-xs text-slate-500">
                Rotation cursors:{" "}
                {overview.services.map((s) => `${s.name} cursor=${s.rotationCursor}`).join(" • ")}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 pr-4">Provider</th>
                  <th className="py-2.5 pr-4">Services</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4">Quota Usage</th>
                  <th className="py-2.5 pr-4">Remaining</th>
                  <th className="py-2.5 pr-4">Total Leads</th>
                  <th className="py-2.5">Test Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.providers.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-4 font-semibold text-slate-900">{p.name}</td>
                    <td className="py-2.5 pr-4 text-xs text-slate-600">
                      {p.services.map((s) => `${s.name} (${s.role[0]})`).join(", ")}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          p.isActive ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {p.isActive ? "ACTIVE" : "INACTIVE"}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-700">
                      {p.usedQuota} / {p.monthlyQuota}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-xs font-bold text-slate-900">
                      {p.remainingQuota}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-700">
                      {p.totalLeadsReceived}
                    </td>
                    <td className="py-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            runAction(`Toggle ${p.name} Active`, () =>
                              fetch("/api/test-tools/provider-state", {
                                method: "PATCH",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  providerId: p.id,
                                  isActive: !p.isActive,
                                }),
                              }),
                            )
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {p.isActive ? "Deactivate" : "Activate"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            runAction(`Exhaust ${p.name} Quota`, () =>
                              fetch("/api/test-tools/provider-state", {
                                method: "PATCH",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  providerId: p.id,
                                  usedQuota: p.monthlyQuota,
                                }),
                              }),
                            )
                          }
                          className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                        >
                          Set 10/10
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Pending Allocations & Failed Notifications */}
      {overview && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                4. Pending Lead Allocations ({overview.pendingAllocations.length})
              </h2>
              <button
                type="button"
                disabled={busyAction !== null || overview.pendingAllocations.length === 0}
                onClick={() =>
                  runAction("Retry Pending Allocations", () =>
                    fetch("/api/test-tools/retry-allocations", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({}),
                    }),
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retry All Pending Allocations
              </button>
            </div>

            {overview.pendingAllocations.length === 0 ? (
              <p className="text-sm text-slate-500">No pending lead allocations.</p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {overview.pendingAllocations.map((lead) => (
                  <div
                    key={lead.id}
                    className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between font-semibold text-slate-900">
                      <span>
                        {lead.customerName} ({lead.mobileNumber}) • {lead.serviceName}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          runAction(`Retry Lead ${lead.id}`, () =>
                            fetch("/api/test-tools/retry-allocations", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ leadId: lead.id }),
                            }),
                          )
                        }
                        className="rounded bg-white px-2 py-0.5 font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200 hover:bg-indigo-50"
                      >
                        Retry
                      </button>
                    </div>
                    <p className="mt-1 flex items-start gap-1 text-amber-900">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      {lead.pendingReason ?? "Pending allocation"}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                5. Failed / Pending Notifications ({overview.failedNotifications.length})
              </h2>
              <button
                type="button"
                disabled={busyAction !== null || overview.failedNotifications.length === 0}
                onClick={() =>
                  runAction("Retry Failed Notifications", () =>
                    fetch("/api/test-tools/retry-notifications", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({}),
                    }),
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retry All Failed Notifications
              </button>
            </div>

            {overview.failedNotifications.length === 0 ? (
              <p className="text-sm text-slate-500">No failed or pending notifications.</p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {overview.failedNotifications.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-xl border border-rose-200 bg-rose-50/50 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between font-semibold text-slate-900">
                      <span>
                        {n.providerName} ({n.recipient}) • {n.serviceName}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          runAction(`Retry Notification ${n.id}`, () =>
                            fetch("/api/test-tools/retry-notifications", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ notificationId: n.id }),
                            }),
                          )
                        }
                        className="rounded bg-white px-2 py-0.5 font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200 hover:bg-emerald-50"
                      >
                        Retry
                      </button>
                    </div>
                    <p className="mt-1 text-rose-800">
                      Attempts: {n.attempts} • Error: {n.lastError ?? "Pending dispatch"}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Payment & Webhook Event History */}
      {overview && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="mb-3 text-base font-bold text-slate-900">
            6. Payment &amp; Webhook Event Audit History
          </h2>

          {overview.paymentEvents.length === 0 ? (
            <p className="text-sm text-slate-500">No webhook events recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Event ID</th>
                    <th className="py-2 pr-3">Order</th>
                    <th className="py-2 pr-3">Signature</th>
                    <th className="py-2 pr-3">Outcome</th>
                    <th className="py-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overview.paymentEvents.map((ev) => (
                    <tr key={ev.id}>
                      <td className="whitespace-nowrap py-2 pr-3 text-slate-500">
                        {new Date(ev.createdAt).toLocaleTimeString()}
                      </td>
                      <td className="whitespace-nowrap py-2 pr-3 font-mono text-slate-700">
                        {ev.eventId ?? "—"}
                      </td>
                      <td className="whitespace-nowrap py-2 pr-3 font-mono text-slate-700">
                        {ev.orderId ?? "—"}
                      </td>
                      <td className="whitespace-nowrap py-2 pr-3">
                        <span
                          className={`rounded px-1.5 py-0.5 font-semibold ${
                            ev.signatureValid
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {ev.signatureValid ? "VALID" : "INVALID"}
                        </span>
                      </td>
                      <td className="whitespace-nowrap py-2 pr-3">
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                          {ev.outcome}
                        </span>
                      </td>
                      <td className="py-2 text-slate-600">{ev.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
