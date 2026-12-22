import { pool } from "../core/db";
import { AppError } from "../core/http";
import { hit } from "../repositories/system";

export async function rateLimit(request: Request, bucket: string, perMinute: number) {
  const client = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if ((await hit(pool(), `${bucket}:${client}`)) > perMinute) {
    throw new AppError(429, "RATE_LIMITED", "Too many requests. Please wait a minute and try again.");
  }
}
