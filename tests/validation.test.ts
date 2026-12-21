import { describe, expect, it } from "vitest";
import { enquiryInputSchema, normalizeMobileNumber, normalizeServiceCode } from "@/lib/validation";

describe("validation & normalization", () => {
  it("normalizes Indian prefixes, spaces, and dashes to canonical 10 digits", () => {
    expect(normalizeMobileNumber("9999999999")).toBe("9999999999");
    expect(normalizeMobileNumber("+91 99999-99999")).toBe("9999999999");
    expect(normalizeMobileNumber("09999999999")).toBe("9999999999");
  });

  it("accepts flexible service type formats", () => {
    expect(normalizeServiceCode("Service 1")).toBe("SERVICE_1");
    expect(normalizeServiceCode("service-2")).toBe("SERVICE_2");
    expect(normalizeServiceCode("SERVICE_3")).toBe("SERVICE_3");
    expect(normalizeServiceCode("unknown")).toBeNull();
  });

  it("validates complete customer enquiry payloads", () => {
    const parsed = enquiryInputSchema.safeParse({
      customerName: "  Riya Verma  ",
      mobileNumber: "+91 98765 43210",
      city: "Pune",
      serviceType: "Service 2",
      description: "Need annual maintenance check for office unit.",
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.customerName).toBe("Riya Verma");
      expect(parsed.data.mobileNumber).toBe("9876543210");
      expect(parsed.data.serviceType).toBe("SERVICE_2");
    }
  });

  it("defaults blank selections to Service 1 and rejects short numbers", () => {
    const missingService = enquiryInputSchema.safeParse({
      customerName: "Riya",
      mobileNumber: "9999999999",
      city: "Pune",
      serviceType: "",
      description: "Need service help urgently",
    });
    expect(missingService.data?.serviceType).toBe("SERVICE_1");

    const shortMobile = enquiryInputSchema.safeParse({
      customerName: "Riya",
      mobileNumber: "12345",
      city: "Pune",
      serviceType: "Service 1",
      description: "Need service help urgently",
    });
    expect(shortMobile.success).toBe(false);
  });
});
