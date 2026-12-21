import { describe, expect, it } from "vitest";
import { selectProvidersForLead, type ProviderCandidate } from "@/lib/distribution";

function makeProvider(order: number, overrides: Partial<ProviderCandidate> = {}): ProviderCandidate {
  return {
    id: `prov_${order}`,
    code: `PROVIDER_${order}`,
    name: `Provider ${order}`,
    email: `provider${order}@prowider.local`,
    displayOrder: order,
    monthlyQuota: 10,
    usedQuota: 0,
    isActive: true,
    subscriptionStatus: "ACTIVE",
    ...overrides,
  };
}

describe("selectProvidersForLead business rules", () => {
  it("Service 1 assigns mandatory Provider 1 and rotates fairly across Providers 2, 3, 4", () => {
    const p1 = makeProvider(1);
    const pool = [makeProvider(2), makeProvider(3), makeProvider(4)];

    let cursor = 0;
    const counts = new Map<string, number>();

    for (let i = 0; i < 6; i++) {
      const res = selectProvidersForLead({
        requiredProviders: 3,
        rotationCursor: cursor,
        mandatoryProviders: [p1],
        poolProviders: pool,
      });

      expect(res.ok).toBe(true);
      if (!res.ok) throw new Error(res.reason);

      expect(res.selected).toHaveLength(3);
      expect(res.selected[0].provider.code).toBe("PROVIDER_1");
      expect(res.selected[0].role).toBe("MANDATORY");

      const uniqueIds = new Set(res.selected.map((s) => s.provider.id));
      expect(uniqueIds.size).toBe(3);

      for (const item of res.selected) {
        counts.set(item.provider.code, (counts.get(item.provider.code) ?? 0) + 1);
      }
      cursor = res.nextCursor;
    }

    expect(counts.get("PROVIDER_1")).toBe(6);
    expect(counts.get("PROVIDER_2")).toBe(4);
    expect(counts.get("PROVIDER_3")).toBe(4);
    expect(counts.get("PROVIDER_4")).toBe(4);
  });

  it("Service 3 assigns mandatory Providers 1 & 4 and rotates 1 across 2,3,5,6,7,8", () => {
    const p1 = makeProvider(1);
    const p4 = makeProvider(4);
    const pool = [2, 3, 5, 6, 7, 8].map((n) => makeProvider(n));

    let cursor = 0;
    const poolPicked: string[] = [];

    for (let i = 0; i < 6; i++) {
      const res = selectProvidersForLead({
        requiredProviders: 3,
        rotationCursor: cursor,
        mandatoryProviders: [p1, p4],
        poolProviders: pool,
      });

      expect(res.ok).toBe(true);
      if (!res.ok) throw new Error(res.reason);

      expect(res.selected.map((s) => s.provider.code).slice(0, 2)).toEqual(["PROVIDER_1", "PROVIDER_4"]);
      poolPicked.push(res.selected[2].provider.code);
      cursor = res.nextCursor;
    }

    expect(poolPicked).toEqual([
      "PROVIDER_2",
      "PROVIDER_3",
      "PROVIDER_5",
      "PROVIDER_6",
      "PROVIDER_7",
      "PROVIDER_8",
    ]);
  });

  it("skips inactive or quota-exhausted pool providers without failing when 2 eligible remain", () => {
    const p5 = makeProvider(5);
    const pool = [
      makeProvider(6, { isActive: false }),
      makeProvider(7, { usedQuota: 5 }),
      makeProvider(8, { usedQuota: 2 }),
    ];

    const res = selectProvidersForLead({
      requiredProviders: 3,
      rotationCursor: 0,
      mandatoryProviders: [p5],
      poolProviders: pool,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error(res.reason);

    expect(res.selected.map((s) => s.provider.code)).toEqual(["PROVIDER_5", "PROVIDER_7", "PROVIDER_8"]);
  });

  it("marks lead pending allocation if a mandatory provider exhausted quota or is inactive", () => {
    const exhaustedP1 = makeProvider(1, { usedQuota: 10, monthlyQuota: 10 });
    const pool = [makeProvider(2), makeProvider(3), makeProvider(4)];

    const resExhausted = selectProvidersForLead({
      requiredProviders: 3,
      rotationCursor: 0,
      mandatoryProviders: [exhaustedP1],
      poolProviders: pool,
    });

    expect(resExhausted.ok).toBe(false);
    if (!resExhausted.ok) {
      expect(resExhausted.reason).toContain("Provider 1");
      expect(resExhausted.reason).toContain("exhausted monthly quota");
    }

    const inactiveP4 = makeProvider(4, { isActive: false });
    const resInactive = selectProvidersForLead({
      requiredProviders: 3,
      rotationCursor: 0,
      mandatoryProviders: [makeProvider(1), inactiveP4],
      poolProviders: [makeProvider(2), makeProvider(3)],
    });

    expect(resInactive.ok).toBe(false);
    if (!resInactive.ok) {
      expect(resInactive.reason).toContain("Provider 4 is inactive");
    }
  });

  it("never performs partial allocation when fewer than 3 eligible providers exist", () => {
    const p1 = makeProvider(1);
    const pool = [
      makeProvider(2, { isActive: false }),
      makeProvider(3, { usedQuota: 10 }),
      makeProvider(4),
    ];

    const res = selectProvidersForLead({
      requiredProviders: 3,
      rotationCursor: 0,
      mandatoryProviders: [p1],
      poolProviders: pool,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toContain("Insufficient eligible pool providers");
    }
  });
});
