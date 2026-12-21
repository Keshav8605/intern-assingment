import { AllocationRole, PrismaClient, SubscriptionStatus } from "@prisma/client";

const prisma = new PrismaClient();

export async function seedDatabase(client: PrismaClient = prisma) {
  const servicesData = [
    {
      code: "SERVICE_1",
      name: "Service 1",
      description: "Primary home & commercial service category 1",
      requiredProviders: 3,
    },
    {
      code: "SERVICE_2",
      name: "Service 2",
      description: "Specialized technical & maintenance service category 2",
      requiredProviders: 3,
    },
    {
      code: "SERVICE_3",
      name: "Service 3",
      description: "Cross-domain premium service category 3",
      requiredProviders: 3,
    },
  ];

  const servicesByCode = new Map<string, string>();
  for (const svc of servicesData) {
    const record = await client.service.upsert({
      where: { code: svc.code },
      update: {
        name: svc.name,
        description: svc.description,
        requiredProviders: svc.requiredProviders,
      },
      create: svc,
    });
    servicesByCode.set(svc.code, record.id);
  }

  const providersByOrder = new Map<number, string>();
  for (let order = 1; order <= 8; order++) {
    const code = `PROVIDER_${order}`;
    const record = await client.provider.upsert({
      where: { code },
      update: {
        name: `Provider ${order}`,
        displayOrder: order,
      },
      create: {
        code,
        name: `Provider ${order}`,
        email: `provider${order}@prowider.local`,
        displayOrder: order,
        monthlyQuota: 10,
        usedQuota: 0,
        isActive: true,
        subscriptionStatus: SubscriptionStatus.ACTIVE,
      },
    });
    providersByOrder.set(order, record.id);
  }

  const allocationRules: Array<{
    providerOrder: number;
    serviceCode: string;
    allocationRole: AllocationRole;
    poolOrder: number | null;
  }> = [
    // Service 1: Provider 1 mandatory; Providers 2, 3, 4 pool
    {
      providerOrder: 1,
      serviceCode: "SERVICE_1",
      allocationRole: AllocationRole.MANDATORY,
      poolOrder: null,
    },
    { providerOrder: 2, serviceCode: "SERVICE_1", allocationRole: AllocationRole.POOL, poolOrder: 0 },
    { providerOrder: 3, serviceCode: "SERVICE_1", allocationRole: AllocationRole.POOL, poolOrder: 1 },
    { providerOrder: 4, serviceCode: "SERVICE_1", allocationRole: AllocationRole.POOL, poolOrder: 2 },

    // Service 2: Provider 5 mandatory; Providers 6, 7, 8 pool
    {
      providerOrder: 5,
      serviceCode: "SERVICE_2",
      allocationRole: AllocationRole.MANDATORY,
      poolOrder: null,
    },
    { providerOrder: 6, serviceCode: "SERVICE_2", allocationRole: AllocationRole.POOL, poolOrder: 0 },
    { providerOrder: 7, serviceCode: "SERVICE_2", allocationRole: AllocationRole.POOL, poolOrder: 1 },
    { providerOrder: 8, serviceCode: "SERVICE_2", allocationRole: AllocationRole.POOL, poolOrder: 2 },

    // Service 3: Providers 1 & 4 mandatory; Providers 2, 3, 5, 6, 7, 8 pool
    {
      providerOrder: 1,
      serviceCode: "SERVICE_3",
      allocationRole: AllocationRole.MANDATORY,
      poolOrder: null,
    },
    {
      providerOrder: 4,
      serviceCode: "SERVICE_3",
      allocationRole: AllocationRole.MANDATORY,
      poolOrder: null,
    },
    { providerOrder: 2, serviceCode: "SERVICE_3", allocationRole: AllocationRole.POOL, poolOrder: 0 },
    { providerOrder: 3, serviceCode: "SERVICE_3", allocationRole: AllocationRole.POOL, poolOrder: 1 },
    { providerOrder: 5, serviceCode: "SERVICE_3", allocationRole: AllocationRole.POOL, poolOrder: 2 },
    { providerOrder: 6, serviceCode: "SERVICE_3", allocationRole: AllocationRole.POOL, poolOrder: 3 },
    { providerOrder: 7, serviceCode: "SERVICE_3", allocationRole: AllocationRole.POOL, poolOrder: 4 },
    { providerOrder: 8, serviceCode: "SERVICE_3", allocationRole: AllocationRole.POOL, poolOrder: 5 },
  ];

  for (const rule of allocationRules) {
    const providerId = providersByOrder.get(rule.providerOrder);
    const serviceId = servicesByCode.get(rule.serviceCode);
    if (!providerId || !serviceId) {
      throw new Error(`Missing seed mapping for ${rule.serviceCode} / Provider ${rule.providerOrder}`);
    }

    await client.providerService.upsert({
      where: {
        providerId_serviceId: { providerId, serviceId },
      },
      update: {
        allocationRole: rule.allocationRole,
        poolOrder: rule.poolOrder,
      },
      create: {
        providerId,
        serviceId,
        allocationRole: rule.allocationRole,
        poolOrder: rule.poolOrder,
      },
    });
  }

  console.log("Seeded 3 services, 8 providers, and 16 persistent allocation rules.");
}

const isDirectExecution =
  typeof process !== "undefined" && Array.isArray(process.argv) && process.argv[1]?.includes("seed");

if (isDirectExecution) {
  seedDatabase()
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
