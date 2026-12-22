import { AppError, route } from "@/server/core/http";
import { dashboardQuery, getDashboard } from "@/server/services/dashboard";

export const dynamic = "force-dynamic";

export const GET = route(async (request) => {
  const query = dashboardQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) throw new AppError(422, "VALIDATION_FAILED", "Invalid query parameters");
  return Response.json(await getDashboard(query.data));
});
