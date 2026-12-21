import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn"] : [],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export function isPrismaUniqueConstraintError(err: unknown, targetField?: string): boolean {
  if (!err || typeof err !== "object") return false;
  const prismaErr = err as { code?: string; meta?: { target?: unknown } };
  if (prismaErr.code !== "P2002") return false;
  if (!targetField) return true;
  const target = prismaErr.meta?.target;
  if (Array.isArray(target)) {
    return target.some((t) => String(t).includes(targetField));
  }
  return String(target ?? "").includes(targetField);
}
