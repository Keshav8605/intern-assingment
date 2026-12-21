import { EnquiryForm } from "@/components/EnquiryForm";

export default function RequestServicePage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Request a Service</h1>
        <p className="mt-1 text-sm text-slate-600">
          Use sample data for this public demo. Service 1 is selected by default. You can change it
          below.
        </p>
      </div>

      <EnquiryForm />
    </div>
  );
}
