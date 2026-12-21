"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Clock, Loader2, Send } from "lucide-react";

interface EnquirySubmissionResponse {
  lead: {
    id: string;
    customerName: string;
    mobileNumber: string;
    city: string;
    serviceCode: string;
    serviceName: string;
    allocationStatus: "ALLOCATED" | "PENDING_ALLOCATION";
    pendingReason: string | null;
    createdAt: string;
  };
  assignedProviders: Array<{
    id: string;
    code: string;
    name: string;
    role: "MANDATORY" | "POOL";
  }>;
  notifications: Array<{
    providerName: string;
    recipient: string;
    status: "SENT" | "FAILED";
    error?: string;
  }>;
}

const SERVICE_OPTIONS = [
  { value: "SERVICE_1", label: "Service 1", hint: "Provider 1 + 2 rotating providers (2, 3, 4)" },
  { value: "SERVICE_2", label: "Service 2", hint: "Provider 5 + 2 rotating providers (6, 7, 8)" },
  { value: "SERVICE_3", label: "Service 3", hint: "Providers 1 & 4 + 1 rotating provider" },
];

export function EnquiryForm() {
  const [customerName, setCustomerName] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [city, setCity] = useState("");
  const [serviceType, setServiceType] = useState("SERVICE_1");
  const [description, setDescription] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [result, setResult] = useState<EnquirySubmissionResponse | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    setFieldErrors({});
    setResult(null);

    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          mobileNumber,
          city,
          serviceType,
          description,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setErrorMessage(data.error || "Unable to submit enquiry.");
        if (data.fieldErrors) {
          setFieldErrors(data.fieldErrors);
        }
        return;
      }

      setResult(data as EnquirySubmissionResponse);
      setDescription("");
    } catch {
      setErrorMessage("Network error while submitting enquiry. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {!result && (
        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="customerName" className="block text-sm font-medium text-slate-700">
                Customer Name
              </label>
              <input
                id="customerName"
                autoComplete="name"
                maxLength={100}
                name="customerName"
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {fieldErrors.customerName?.[0] && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.customerName[0]}</p>
              )}
            </div>

            <div>
              <label htmlFor="mobileNumber" className="block text-sm font-medium text-slate-700">
                Mobile Number
              </label>
              <input
                id="mobileNumber"
                autoComplete="tel"
                maxLength={32}
                name="mobileNumber"
                type="tel"
                required
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="e.g. 9999999999"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {fieldErrors.mobileNumber?.[0] && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.mobileNumber[0]}</p>
              )}
            </div>

            <div>
              <label htmlFor="city" className="block text-sm font-medium text-slate-700">
                City
              </label>
              <input
                id="city"
                autoComplete="address-level2"
                maxLength={80}
                name="city"
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Bengaluru"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {fieldErrors.city?.[0] && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.city[0]}</p>
              )}
            </div>

            <div>
              <label htmlFor="serviceType" className="block text-sm font-medium text-slate-700">
                Service Type
              </label>
              <select
                id="serviceType"
                name="serviceType"
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {SERVICE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {fieldErrors.serviceType?.[0] && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.serviceType[0]}</p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="description" className="block text-sm font-medium text-slate-700">
              Description of the Requirement
            </label>
            <textarea
              id="description"
              maxLength={2000}
              name="description"
              rows={4}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe your service requirement, timeline, and specifics..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            {fieldErrors.description?.[0] && (
              <p className="mt-1 text-xs text-red-600">{fieldErrors.description[0]}</p>
            )}
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <div>
                <p className="font-semibold">Enquiry Not Submitted</p>
                <p>{errorMessage}</p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-slate-500">One enquiry per mobile number for each service.</p>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Submitting...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Submit Enquiry
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {result && (
        <div
          role="status"
          className={`rounded-2xl border p-6 shadow-sm ${
            result.lead.allocationStatus === "ALLOCATED"
              ? "border-emerald-200 bg-emerald-50/60"
              : "border-amber-200 bg-amber-50/70"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              {result.lead.allocationStatus === "ALLOCATED" ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600" />
              ) : (
                <Clock className="mt-0.5 h-5 w-5 text-amber-600" />
              )}
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {result.lead.allocationStatus === "ALLOCATED"
                    ? `Enquiry Saved & Distributed to 3 Providers`
                    : `Enquiry Saved as Pending Allocation`}
                </h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  Lead <code className="font-mono text-xs">{result.lead.id}</code> for{" "}
                  <span className="font-medium">{result.lead.serviceName}</span> (
                  {result.lead.mobileNumber})
                </p>
              </div>
            </div>

            <Link
              href="/dashboard"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              View on Dashboard →
            </Link>
          </div>

          <button
            type="button"
            className="mt-4 text-sm font-semibold text-indigo-700 underline"
            onClick={() => setResult(null)}
          >
            Request another service
          </button>
          {result.lead.pendingReason && (
            <p className="mt-3 rounded-lg border border-amber-200 bg-white px-3.5 py-2 text-sm text-amber-900">
              <span className="font-semibold">Pending Reason:</span> {result.lead.pendingReason}
            </p>
          )}

          {result.assignedProviders.length > 0 && (
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {result.assignedProviders.map((provider) => {
                const notif = result.notifications.find((n) => n.providerName === provider.name);
                return (
                  <div
                    key={provider.id}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-900">{provider.name}</span>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          provider.role === "MANDATORY"
                            ? "bg-indigo-50 text-indigo-700"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {provider.role}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-500">
                      Notification ·
                      <span
                        className={
                          notif?.status === "SENT"
                            ? "font-medium text-emerald-700"
                            : "font-medium text-amber-700"
                        }
                      >
                        {notif?.status ?? "PENDING"}
                      </span>
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
