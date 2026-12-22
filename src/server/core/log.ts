/** Structured JSON logs. Callers pass ids only, never customer details. */
export function log(level: "info" | "warn" | "error", message: string, fields: Record<string, unknown> = {}): void {
  if (process.env.LOG_LEVEL === "silent") return;
  console.log(JSON.stringify({ time: new Date().toISOString(), level, message, ...fields }));
}
