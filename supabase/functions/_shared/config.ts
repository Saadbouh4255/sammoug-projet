export function pinPepper(): string | null {
  const value = Deno.env.get("PIN_PEPPER");
  if (!value || value.length < 32) return null;
  return value;
}

export function ownerRecoverySecret(): string | null {
  const value = Deno.env.get("OWNER_RECOVERY_SECRET");
  if (!value || value.length < 32) return null;
  return value;
}

export function bootstrapSecret(): string | null {
  const value = Deno.env.get("BOOTSTRAP_SECRET");
  if (!value || value.length < 32) return null;
  return value;
}

export function headerSecret(req: Request, name: string): string {
  return req.headers.get(name)?.trim() ?? "";
}
