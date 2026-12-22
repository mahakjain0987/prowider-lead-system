import { route } from "@/server/core/http";

export const dynamic = "force-dynamic";
export const GET = route(async () => Response.json({ status: "ok" }));
