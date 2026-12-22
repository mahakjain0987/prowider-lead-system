/** Reads a required secret. There are deliberately no fallback values. */
export function requireEnv(name: "DATABASE_URL" | "ADMIN_TOKEN" | "WEBHOOK_SECRET"): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}
