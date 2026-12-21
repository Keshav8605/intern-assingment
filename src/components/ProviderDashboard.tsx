"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Radio, RefreshCw, Search, Wifi, WifiOff } from "lucide-react";
import { ProviderCard, type ProviderSectionData } from "./ProviderCard";

interface DashboardResponse {
  unlocked: boolean;
  summary: {
    totalLeads: number;
    allocatedLeads: number;
    pendingLeads: number;
    failedNotifications: number;
    latestEventId: number;
  };
  providers: ProviderSectionData[];
}

export function ProviderDashboard() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [serviceFilter, setServiceFilter] = useState("ALL");
  const [providerPages, setProviderPages] = useState<Record<string, number>>({});

  const [streamStatus, setStreamStatus] = useState<"connecting" | "live" | "reconnecting">("connecting");
  const requestRef = useRef<AbortController | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setProviderPages({});
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const pagesParam = useMemo(() => {
    const entries = Object.entries(providerPages).filter(([, page]) => page > 1);
    if (entries.length === 0) return "";
    return entries.map(([code, page]) => `${code}:${page}`).join(",");
  }, [providerPages]);

  const fetchDashboard = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    try {
      const qs = new URLSearchParams();
      if (debouncedSearch) qs.set("search", debouncedSearch);
      if (serviceFilter !== "ALL") qs.set("service", serviceFilter);
      if (pagesParam) qs.set("pages", pagesParam);
      qs.set("pageSize", "5");

      const response = await fetch(`/api/dashboard?${qs.toString()}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`Dashboard request failed (${response.status})`);
      }

      const payload = (await response.json()) as DashboardResponse;
      if (controller.signal.aborted) return;
      setData(payload);
      setError(null);
      setLastUpdatedAt(new Date().toLocaleTimeString());
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : "Failed to load dashboard");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [debouncedSearch, serviceFilter, pagesParam]);

  const fetchRef = useRef(fetchDashboard);
  fetchRef.current = fetchDashboard;

  useEffect(() => {
    fetchDashboard();
    return () => requestRef.current?.abort();
  }, [fetchDashboard]);

  // Real-time SSE connection for automatic updates across browser tabs without refresh
  useEffect(() => {
    let eventSource: EventSource | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      setStreamStatus("connecting");
      eventSource = new EventSource("/api/dashboard/stream");

      eventSource.addEventListener("connected", () => {
        if (!closed) {
          setStreamStatus("live");
          fetchRef.current();
        }
      });

      eventSource.addEventListener("update", () => {
        if (!closed) fetchRef.current();
      });

      eventSource.onerror = () => {
        if (!closed) {
          setStreamStatus("reconnecting");
        }
      };
    };

    connect();
    const refresh = () => {
      if (!document.hidden) fetchRef.current();
    };
    const timer = setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);

    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      closed = true;
      eventSource?.close();
    };
  }, []);

  function handlePageChange(providerCode: string, nextPage: number) {
    setProviderPages((prev) => ({ ...prev, [providerCode]: Math.max(1, nextPage) }));
  }

  return (
    <div className="space-y-6">
      {/* Live Status & Summary Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Provider dashboard</h1>
            {streamStatus === "live" ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                <Wifi className="h-3.5 w-3.5" />
                Live
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 ring-1 ring-inset ring-amber-200">
                <WifiOff className="h-3.5 w-3.5" />
                {streamStatus === "connecting" ? "Connecting Live Stream..." : "Reconnecting..."}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            All 8 providers
            {lastUpdatedAt ? ` Last synced at ${lastUpdatedAt}.` : ""}
            {data && !data.unlocked && (
              <>
                {" "}
                · Contact details hidden.{" "}
                <Link href="/test-tools" className="font-semibold text-indigo-700 underline">
                  Unlock evaluator view
                </Link>{" "}
                for full lead details and search.
              </>
            )}
          </p>
        </div>

        {data && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="rounded-lg bg-slate-100 px-3 py-2 font-medium text-slate-700">
              Total Leads: <span className="font-bold text-slate-900">{data.summary.totalLeads}</span>
            </div>
            <div className="rounded-lg bg-emerald-50 px-3 py-2 font-medium text-emerald-800">
              Allocated: <span className="font-bold">{data.summary.allocatedLeads}</span>
            </div>
            <div className="rounded-lg bg-amber-50 px-3 py-2 font-medium text-amber-800">
              Pending: <span className="font-bold">{data.summary.pendingLeads}</span>
            </div>
            <div className="rounded-lg bg-rose-50 px-3 py-2 font-medium text-rose-800">
              Failed Emails: <span className="font-bold">{data.summary.failedNotifications}</span>
            </div>
          </div>
        )}
      </div>

      {/* Search & Service Filter Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label="Search leads"
            maxLength={100}
            placeholder={
              data?.unlocked ? "Search by customer, mobile, city or requirement" : "Search by city"
            }
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by service"
            value={serviceFilter}
            onChange={(e) => {
              setServiceFilter(e.target.value);
              setProviderPages({});
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="ALL">All Services</option>
            <option value="SERVICE_1">Service 1</option>
            <option value="SERVICE_2">Service 2</option>
            <option value="SERVICE_3">Service 3</option>
          </select>

          <button
            type="button"
            onClick={() => fetchDashboard()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" />
            Sync Now
          </button>
        </div>
      </div>

      {loading && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          <Radio className="mx-auto mb-2 h-5 w-5 animate-pulse text-indigo-600" />
          Loading all 8 provider dashboards from database...
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      {data && (
        <div className="space-y-6">
          <nav aria-label="Jump to provider" className="grid grid-cols-4 gap-2 lg:grid-cols-8">
            {data.providers.map((p) => (
              <a
                key={p.code}
                href={`#${p.code}`}
                className="rounded-xl border border-slate-200 bg-white p-2 text-center text-xs hover:border-indigo-400 sm:p-3"
              >
                <span className="font-semibold">{p.name}</span>
                <span className="mt-1 block text-slate-500">{p.pagination.totalItems} leads</span>
              </a>
            ))}
          </nav>
          {data.providers.map((provider) => (
            <ProviderCard key={provider.id} provider={provider} onPageChange={handlePageChange} />
          ))}
        </div>
      )}
    </div>
  );
}
