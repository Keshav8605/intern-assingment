export function startOfMonth(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

// Reads reflect the new UTC month before the first allocation persists the reset.
export function currentUsage(provider: { usedQuota: number; quotaResetAt: Date }) {
  return provider.quotaResetAt < startOfMonth() ? 0 : provider.usedQuota;
}
