"use client";

import { ChevronLeft, ChevronRight, MailCheck, MailWarning, Clock } from "lucide-react";

export interface ProviderLeadItem {
  assignmentId: string;
  leadId: string;
  customerName: string;
  mobileNumber: string;
  city: string;
  serviceCode: string;
  serviceName: string;
  description: string;
  allocationRole: "MANDATORY" | "POOL";
  receivedAt: string;
  notificationStatus: "PENDING" | "SENT" | "FAILED";
}

export interface ProviderSectionData {
  id: string;
  code: string;
  name: string;

  displayOrder: number;
  isActive: boolean;
  subscriptionStatus: "ACTIVE" | "INACTIVE" | "PAST_DUE";
  monthlyQuota: number;
  usedQuota: number;
  remainingQuota: number;
  totalLeadsReceived: number;
  servicesOffered: Array<{
    code: string;
    name: string;
    role: "MANDATORY" | "POOL";
  }>;
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
  leads: ProviderLeadItem[];
}

interface ProviderCardProps {
  provider: ProviderSectionData;
  onPageChange: (providerCode: string, nextPage: number) => void;
}

export function ProviderCard({ provider, onPageChange }: ProviderCardProps) {
  const usagePct =
    provider.monthlyQuota > 0
      ? Math.min(100, Math.round((provider.usedQuota / provider.monthlyQuota) * 100))
      : 100;

  return (
    <section
      id={provider.code}
      className="scroll-mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">{provider.name}</h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  provider.isActive && provider.subscriptionStatus === "ACTIVE"
                    ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200"
                    : "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200"
                }`}
              >
                {provider.isActive
                  ? provider.subscriptionStatus === "ACTIVE"
                    ? "Active"
                    : "Subscription inactive"
                  : "Inactive"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-medium text-slate-500">Services Offered:</span>
              {provider.servicesOffered.map((svc) => (
                <span
                  key={svc.code}
                  className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 font-medium text-slate-700 ring-1 ring-inset ring-slate-200"
                >
                  {svc.name}
                  <span
                    className={`text-[10px] font-semibold ${
                      svc.role === "MANDATORY" ? "text-indigo-600" : "text-slate-400"
                    }`}
                  >
                    ({svc.role === "MANDATORY" ? "Mandatory" : "Pool"})
                  </span>
                </span>
              ))}
            </div>
          </div>

          <div className="grid w-full grid-cols-3 gap-1 sm:w-auto sm:gap-3 text-center sm:gap-4">
            <div className="rounded-xl border border-slate-200 bg-white px-1 py-2 sm:px-3">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Monthly Quota
              </p>
              <p className="mt-0.5 text-lg font-bold text-slate-900">{provider.monthlyQuota}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-1 py-2 sm:px-3">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Leads Received
              </p>
              <p className="mt-0.5 text-lg font-bold text-indigo-700">{provider.totalLeadsReceived}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-1 py-2 sm:px-3">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Remaining Quota
              </p>
              <p
                className={`mt-0.5 text-lg font-bold ${
                  provider.remainingQuota === 0 ? "text-rose-600" : "text-emerald-700"
                }`}
              >
                {provider.remainingQuota}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-3">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              Cycle Usage: {provider.usedQuota} / {provider.monthlyQuota}
            </span>
            <span>{usagePct}% used</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className={`h-full transition-all duration-300 ${
                usagePct >= 100 ? "bg-rose-500" : usagePct >= 80 ? "bg-amber-500" : "bg-indigo-600"
              }`}
              style={{ width: `${usagePct}%` }}
            />
          </div>
        </div>
      </div>

      {provider.leads.length === 0 ? (
        <div className="px-5 py-6 text-center text-sm text-slate-500">
          No matching leads received yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/40 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2.5">Customer</th>
                <th className="px-4 py-2.5">Mobile</th>
                <th className="px-4 py-2.5">City</th>
                <th className="px-4 py-2.5">Service</th>
                <th className="px-4 py-2.5">Requirement</th>
                <th className="px-4 py-2.5">Notification</th>
                <th className="px-4 py-2.5">Date Received</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {provider.leads.map((lead) => (
                <tr key={lead.assignmentId} className="hover:bg-slate-50/60">
                  <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                    {lead.customerName}
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {lead.allocationRole}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-700">
                    {lead.mobileNumber}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600">{lead.city}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                      {lead.serviceName}
                    </span>
                  </td>
                  <td
                    className="min-w-[12rem] max-w-xs break-words [overflow-wrap:anywhere] px-4 py-3 text-slate-600"
                    title={lead.description}
                  >
                    {lead.description}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {lead.notificationStatus === "SENT" ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                        <MailCheck className="h-3.5 w-3.5" />
                        Sent
                      </span>
                    ) : lead.notificationStatus === "FAILED" ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700">
                        <MailWarning className="h-3.5 w-3.5" />
                        Failed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                        <Clock className="h-3.5 w-3.5" />
                        Pending
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                    {new Date(lead.receivedAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {provider.pagination.totalItems > 0 && (
        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/40 px-4 py-2.5 text-xs text-slate-600">
          <span>
            Showing page {provider.pagination.page} of {provider.pagination.totalPages} (
            {provider.pagination.totalItems} matching leads)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={provider.pagination.page <= 1}
              onClick={() => onPageChange(provider.code, provider.pagination.page - 1)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={provider.pagination.page >= provider.pagination.totalPages}
              onClick={() => onPageChange(provider.code, provider.pagination.page + 1)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
