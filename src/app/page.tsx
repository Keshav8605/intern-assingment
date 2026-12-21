"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, Inbox, Pin, RefreshCw, Shuffle, Workflow } from "lucide-react";

type Provider = {
  code: string;
  name: string;
  active: boolean;
  remaining: number;
  quota: number;
  displayOrder: number;
};
type Service = {
  name: string;
  code: string;
  mandatoryProviders: Provider[];
  poolProviders: Provider[];
  next: { name: string; role: string }[];
  reason: string | null;
};

export default function HomePage() {
  const [index, setIndex] = useState(0);
  const [services, setServices] = useState<Service[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      if (document.hidden) return;
      setBusy(true);
      try {
        const res = await fetch("/api/services", { cache: "no-store", signal: controller.signal });
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!data.services.length) throw new Error();
        setServices(data.services);
        setError(false);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }
    load();
    window.addEventListener("focus", load);
    return () => {
      controller.abort();
      window.removeEventListener("focus", load);
    };
  }, [refresh]);
  const current = services[index];
  const providers = services
    .slice(0, 2)
    .flatMap((s) => [...s.mandatoryProviders, ...s.poolProviders])
    .sort((a, b) => a.displayOrder - b.displayOrder);
  return (
    <div className="space-y-10 lg:pt-5">
      <section className="grid items-center gap-9 lg:grid-cols-[.88fr_1.12fr] lg:gap-12">
        <div>
          <p className="mb-5 flex items-center gap-2 text-xs font-bold uppercase tracking-[.16em] text-indigo-700">
            <span className="h-0.5 w-6 bg-indigo-500" />
            Lead distribution
          </p>
          <h1 className="text-[clamp(2.65rem,5.2vw,4.3rem)] font-bold leading-[1.06] tracking-[-.065em]">
            One enquiry.
            <br />
            <span className="text-indigo-600">Three providers.</span>
          </h1>
          <p className="mt-5 max-w-md text-[17px] leading-7 text-slate-600">
            Prowider matches each request with three available providers. Required partners get every
            match, and the rest take turns.
          </p>
          <div className="mt-7 flex flex-wrap gap-3 text-sm font-semibold">
            <Link
              href="/request-service"
              className="inline-flex items-center gap-3 rounded-xl bg-indigo-600 px-5 py-3.5 text-white shadow-sm hover:bg-indigo-700"
            >
              Request a service <ArrowRight size={17} />
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3.5 hover:bg-slate-50"
            >
              Dashboard <ArrowUpRight size={16} />
            </Link>
          </div>
        </div>
        <div className="diagram rounded-[24px] p-5 text-white shadow-xl shadow-indigo-950/10 sm:p-7">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold tracking-tight">Routing preview</h2>
            <button
              aria-label="Refresh routing preview"
              disabled={busy}
              onClick={() => setRefresh((v) => v + 1)}
              className="rounded-lg border border-white/20 p-2 hover:bg-white/10"
            >
              <RefreshCw size={15} className={busy ? "animate-spin" : ""} />
            </button>
          </div>
          <div className="my-5 flex gap-1 rounded-xl bg-black/25 p-1 text-[13px] font-medium">
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                aria-pressed={n === index + 1}
                onClick={() => setIndex(n - 1)}
                className={`flex-1 rounded-lg py-2 ${index === n - 1 ? "bg-white text-indigo-950" : "text-indigo-100 hover:bg-white/10"}`}
              >
                Service {n}
              </button>
            ))}
          </div>
          <div aria-live="polite" className="flex min-h-[194px] items-center">
            {error || !current || current.reason ? (
              <p className="mx-auto max-w-xs text-center text-sm leading-6 text-indigo-100">
                {error
                  ? "Preview unavailable. Refresh to try again."
                  : current?.reason
                    ? "Waiting for capacity. " + current.reason
                    : "Loading provider availability…"}
              </p>
            ) : (
              <>
                <div className="w-[23%] text-center">
                  <div className="mx-auto mb-2 grid h-12 w-12 place-items-center rounded-2xl border border-indigo-300/40 bg-indigo-400/20">
                    <Inbox size={23} />
                  </div>
                  <p className="text-xs font-semibold">{current.name}</p>
                </div>
                <div className="relative w-[30%]">
                  <svg
                    aria-hidden
                    viewBox="0 0 150 196"
                    preserveAspectRatio="none"
                    className="h-[196px] w-full overflow-visible"
                  >
                    {[
                      "M0 98 H150",
                      "M60 98 C110 98 87 28 135 28 H150",
                      "M60 98 C110 98 87 168 135 168 H150",
                    ].map((d) => (
                      <path
                        key={d}
                        d={d}
                        fill="none"
                        className="route-line"
                        stroke="#a5b4fc"
                        strokeWidth="2"
                      />
                    ))}
                  </svg>
                  <span className="absolute left-[36%] top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-indigo-500 p-2.5 shadow-lg ring-4 ring-indigo-400/20">
                    <Workflow size={19} />
                  </span>
                </div>
                <div className="w-[47%] space-y-3.5">
                  {current.next.map((p) => (
                    <div
                      key={p.name}
                      className="flex h-14 items-center gap-3 rounded-xl border border-white/15 bg-[#303259] px-3"
                    >
                      <span
                        className={`hidden rounded-lg p-2 sm:block ${p.role === "MANDATORY" ? "bg-emerald-300/10 text-emerald-200" : "bg-indigo-300/15 text-indigo-200"}`}
                      >
                        {p.role === "MANDATORY" ? <Pin size={16} /> : <Shuffle size={16} />}
                      </span>
                      <div>
                        <p className="text-sm font-semibold">{p.name}</p>
                        <p className="text-[11px] text-indigo-100">
                          {p.role === "MANDATORY" ? "Mandatory" : "Rotation"}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
          <div className="mt-5 border-t border-white/15 pt-4 text-xs leading-5 text-indigo-100">
            Preview the next match without using any quota.
          </div>
        </div>
      </section>
      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Provider capacity</h2>
            <p className="mt-1 text-sm text-slate-500">Monthly leads remaining across all services</p>
          </div>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-700 hover:underline"
          >
            View leads <ArrowRight size={15} />
          </Link>
        </div>
        {error ? (
          <p role="alert">Capacity unavailable.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
            {providers.map((p) => (
              <div key={p.code} className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <p className="text-[13px] font-medium text-slate-600">{p.name}</p>
                <p className="my-2 text-[23px] font-bold tracking-tight">
                  {p.active ? (
                    <>
                      {p.remaining}
                      <span className="text-sm font-medium text-slate-500"> / {p.quota}</span>
                    </>
                  ) : (
                    <span className="text-sm">Inactive</span>
                  )}
                </p>
                <div className="flex gap-0.5">
                  {Array.from({ length: p.quota }, (_, i) => (
                    <span
                      key={i}
                      className={`h-3 flex-1 rounded-sm ${p.active && p.remaining > i ? "bg-indigo-500" : "bg-slate-200"}`}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
