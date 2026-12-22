import { randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { requireEnv } from "./config";
import { log } from "./log";

export class AppError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: unknown) {
    super(message);
  }
}

const MAX_BODY_BYTES = 10_000;

/** Wraps a route handler: request id, consistent JSON errors, no stack traces to clients. */
export function route(handler: (request: Request) => Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    const requestId = randomUUID();
    let response: Response;
    try {
      response = await handler(request);
    } catch (error) {
      if (error instanceof AppError) {
        response = Response.json(
          { error: { code: error.code, message: error.message, details: error.details, requestId } },
          { status: error.status },
        );
      } else {
        log("error", "unhandled error", { requestId, error: String(error) });
        response = Response.json(
          { error: { code: "INTERNAL", message: "Something went wrong. Please try again.", requestId } },
          { status: 500 },
        );
      }
    }
    response.headers.set("x-request-id", requestId);
    response.headers.set("cache-control", "no-store");
    log("info", "request", { requestId, method: request.method, path: new URL(request.url).pathname, status: response.status });
    return response;
  };
}

export async function readBody(request: Request): Promise<string> {
  const text = await request.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) throw new AppError(413, "PAYLOAD_TOO_LARGE", "Request body is too large");
  return text;
}

export function parse<T extends z.ZodType>(schema: T, raw: string): z.infer<T> {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new AppError(400, "INVALID_JSON", "Request body must be valid JSON");
  }
  const result = schema.safeParse(json);
  if (!result.success) {
    throw new AppError(422, "VALIDATION_FAILED", "Please correct the highlighted fields",
      result.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })));
  }
  return result.data;
}

export function requireAdmin(request: Request): void {
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${requireEnv("ADMIN_TOKEN")}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new AppError(401, "UNAUTHORIZED", "A valid admin token is required");
  }
}
