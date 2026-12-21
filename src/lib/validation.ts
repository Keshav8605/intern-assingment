import { z } from "zod";

export const VALID_SERVICE_CODES = ["SERVICE_1", "SERVICE_2", "SERVICE_3"] as const;
export type ServiceCode = (typeof VALID_SERVICE_CODES)[number];

/**
 * Normalizes user-provided phone numbers to canonical digits so duplicates
 * like "9999999999", "99999-99999", and "+91 9999999999" resolve identically.
 */
export function normalizeMobileNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return digits.slice(1);
  }
  return digits;
}

/**
 * Accepts "SERVICE_1", "Service 1", "service-1", "1", etc.
 */
export function normalizeServiceCode(raw: string): ServiceCode | null {
  const normalized = raw
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  if (normalized === "SERVICE_1" || normalized === "1") return "SERVICE_1";
  if (normalized === "SERVICE_2" || normalized === "2") return "SERVICE_2";
  if (normalized === "SERVICE_3" || normalized === "3") return "SERVICE_3";
  return null;
}

export const enquiryInputSchema = z.object({
  customerName: z
    .string()
    .trim()
    .min(2, "Customer name must be at least 2 characters")
    .max(100, "Customer name must be under 100 characters"),
  mobileNumber: z
    .string()
    .trim()
    .max(32)
    .regex(/^\+?[\d ()-]+$/, "Enter a phone number without letters")
    .transform((val) => normalizeMobileNumber(val))
    .refine((val) => /^\d{10,15}$/.test(val), {
      message: "Mobile number must contain 10 to 15 digits",
    }),
  city: z
    .string()
    .trim()
    .min(2, "City must be at least 2 characters")
    .max(80, "City must be under 80 characters"),
  serviceType: z
    .string()
    .trim()
    .optional()
    .transform((val) => val || "SERVICE_1")
    .transform((val, ctx) => {
      const code = normalizeServiceCode(val);
      if (!code) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Service type must be Service 1, Service 2, or Service 3",
        });
        return z.NEVER;
      }
      return code;
    }),
  description: z
    .string()
    .trim()
    .min(5, "Description must be at least 5 characters")
    .max(2000, "Description must be under 2000 characters"),
});

export type ValidatedEnquiryInput = z.infer<typeof enquiryInputSchema>;

export const subscribeInputSchema = z.object({
  providerId: z.string().trim().min(1, "Provider ID or code is required"),
  amountInr: z.literal(999).default(999),
});

export const webhookPayloadSchema = z
  .object({
    eventId: z.string().trim().min(3, "eventId is required").max(120),
    eventType: z.enum(["payment.succeeded", "payment.failed"]),
    orderId: z.string().trim().min(3).max(120).optional(),
    paymentId: z.string().trim().min(3).max(120).optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .refine((data) => Boolean(data.orderId || data.paymentId), {
    message: "Either orderId or paymentId is required",
  });
