import { supabase } from "@/lib/supabase";
import { toAppError, AppError } from "@/lib/errors";
import { callEdge } from "@/lib/edge";
import type { Profile } from "@/types";

export async function loadProfile(userId: string, own = true): Promise<Profile | null> {
  if (!supabase) throw new AppError("missing_supabase_config", "لم يتم إعداد اتصال Supabase.", 500);
  let query = supabase
    .from("profiles")
    .select("id, full_name, phone, role, status");

  query = own ? query.eq("id", userId) : query.eq("id", userId);

  const { data, error } = await query.maybeSingle();
  if (error) throw toAppError(error);
  return (data as Profile | null) ?? null;
}

export async function signInWithPin(phone: string, pin: string): Promise<Profile> {
  if (!supabase) throw new AppError("missing_supabase_config", "لم يتم إعداد اتصال Supabase.", 500);

  const result = await callEdge<{ ok: boolean; token_hash: string }>("auth-login", {
    phone,
    pin,
  });

  if (!result?.token_hash) {
    throw new AppError("server_error", "تعذر بدء الجلسة. حاولي مرة أخرى.", 500);
  }

  const { data, error } = await supabase.auth.verifyOtp({
    type: "magiclink",
    token_hash: result.token_hash,
  });

  if (error || !data.session) {
    throw toAppError(error, "تعذر بدء الجلسة. حاولي مرة أخرى.");
  }

  const profile = await loadProfile(data.session.user.id);
  if (!profile) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    throw new AppError("account_not_approved", "لم يتم العثور على ملف الحساب. يرجى التواصل مع الإدارة.", 403);
  }

  return profile;
}

export async function registerAdmin(input: {
  full_name: string;
  phone: string;
  pin: string;
  pin_confirm: string;
}): Promise<string> {
  const result = await callEdge<{ ok: boolean; message: string }>("auth-register", input);
  return result.message;
}

export async function completePinReset(input: {
  phone: string;
  code: string;
  new_pin: string;
  pin_confirm: string;
}): Promise<string> {
  const result = await callEdge<{ ok: boolean; message: string }>("auth-confirm-reset", input);
  return result.message;
}

export async function signOut(): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.auth.signOut();
  } catch {
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  }
}

export async function getSessionUserId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}
