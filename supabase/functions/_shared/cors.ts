export function getCorsHeaders(req: Request): Record<string, string> {
  const configured = (Deno.env.get("APP_ORIGIN") ?? "*")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const origin = req.headers.get("origin") ?? "";

  let allowOrigin = "*";
  if (!configured.includes("*")) {
    allowOrigin = configured.includes(origin) ? origin : (configured[0] ?? "null");
  }

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-bootstrap-secret, x-recovery-secret",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

export function preflight(req: Request): Response | null {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  return null;
}
