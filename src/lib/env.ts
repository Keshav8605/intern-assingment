function requiredSecret(name: string, min: number) {
  const value = process.env[name]?.trim();
  if (
    !value ||
    value.length < min ||
    (process.env.NODE_ENV === "production" && value.startsWith("prowider-"))
  ) {
    throw new Error(`Configure a private ${name} of at least ${min} characters.`);
  }
  return value;
}
export const getWebhookSecret = () => requiredSecret("WEBHOOK_SECRET", 32);
export const getSessionSigningSecret = () => requiredSecret("SESSION_SIGNING_SECRET", 32);
export const getTestToolsAccessKey = () => requiredSecret("TEST_TOOLS_ACCESS_KEY", 16);
