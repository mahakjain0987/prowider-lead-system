import { pool } from "@/server/core/db";
import { AppError, route } from "@/server/core/http";

export const dynamic = "force-dynamic";
export const GET = route(async () => {
  try {
    await pool().query("SELECT 1 FROM providers LIMIT 1");
  } catch {
    throw new AppError(503, "NOT_READY", "Database is not available");
  }
  return Response.json({ status: "ready" });
});
