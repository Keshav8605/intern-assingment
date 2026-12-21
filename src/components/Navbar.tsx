"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Workflow, FlaskConical, Plus } from "lucide-react";

export function Navbar() {
  const path = usePathname();
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-[1220px] flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
        <Link href="/" className="flex items-center gap-2 text-[22px] font-extrabold tracking-[-.055em]">
          <span className="rounded-xl bg-indigo-600 p-2 text-white">
            <Workflow size={21} strokeWidth={2.4} />
          </span>
          Prowider
        </Link>
        <nav
          aria-label="Main"
          className="order-3 flex w-full justify-between gap-1 text-sm font-medium sm:order-none sm:w-auto sm:gap-3"
        >
          {[
            ["/", "Overview"],
            ["/dashboard", "Dashboard"],
            ["/test-tools", "Test tools"],
          ].map(([url, label]) => (
            <Link
              key={url}
              href={url}
              aria-current={path === url ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 ${path === url ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100"}`}
            >
              {url === "/test-tools" && <FlaskConical size={15} />}
              {label}
            </Link>
          ))}
        </nav>
        <Link
          href="/request-service"
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Plus size={16} />
          New enquiry
        </Link>
      </div>
    </header>
  );
}
