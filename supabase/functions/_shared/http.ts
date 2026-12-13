import { getCorsHeaders } from "./cors.ts";

export function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...getCorsHeaders(req),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function fail(
  req: Request,
  code: string,
  message: string,
  status = 400,
  extra: Record<string, unknown> = {},
): Response {
  return json(req, { error: code, message, ...extra }, status);
}

export async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > 8_192) return null;
  try {
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export function requirePost(req: Request): Response | null {
  if (req.method !== "POST") {
    return fail(req, "method_not_allowed", "طلب غير صالح.", 405);
  }
  return null;
}

export function serverError(req: Request, error: unknown): Response {
  console.error("edge error:", error instanceof Error ? error.message : "unknown");
  return fail(req, "server_error", "تعذر إتمام العملية. حاولي مرة أخرى بعد قليل.", 500);
}
