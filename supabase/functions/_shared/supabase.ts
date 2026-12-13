import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.120.0";

export function adminClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not configured");
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function requireUser(
  admin: SupabaseClient,
  req: Request,
): Promise<{ id: string; email?: string } | null> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  return { id: data.user.id, email: data.user.email ?? undefined };
}

export interface ProfileRow {
  id: string;
  full_name: string;
  phone: string;
  role: "owner" | "admin";
  status: "pending" | "approved" | "disabled" | "rejected";
}

export async function getProfile(
  admin: SupabaseClient,
  userId: string,
): Promise<ProfileRow | null> {
  const { data, error } = await admin
    .from("profiles")
    .select("id, full_name, phone, role, status")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return (data as ProfileRow | null) ?? null;
}
