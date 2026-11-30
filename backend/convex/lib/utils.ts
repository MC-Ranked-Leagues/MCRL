import type { z } from "zod";

type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue | undefined };

type JsonRecord = Record<string, JsonValue | undefined>;

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

export function jsonError(
  message: string,
  status: number,
  details?: JsonRecord
): Response {
  console.error(`[HTTP ${status}] ${message}`, details ?? {});
  return jsonResponse({ error: message, status, ...details }, status);
}

export function extractQueryParams<T>(
  request: Request,
  schema: z.ZodType<T>
): { data: T } | { errorResponse: Response } {
  const url = new URL(request.url);
  const raw: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    raw[key] = value;
  });

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    console.error("[HTTP] Query param validation failed", parsed.error.issues);
    return {
      errorResponse: jsonError("Invalid query parameters.", 400, {
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      }),
    };
  }
  return { data: parsed.data };
}
