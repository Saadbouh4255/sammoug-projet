import { env, hasSupabaseConfig } from "./env";
import { toAppError, AppError } from "./errors";
import { supabase } from "./supabase";

interface EdgeOptions {
  headers?: Record<string, string>;
}

/**
 * Calls a Supabase Edge Function with the anon key and (when available) the
 * current session token. Server messages are already Arabic and are surfaced
 * directly to the user.
 */
export async function callEdge<T>(
  name: string,
  body: Record<string, unknown>,
  options: EdgeOptions = {},
): Promise<T> {
  if (!hasSupabaseConfig) {
    throw new AppError("missing_supabase_config", "لم يتم إعداد اتصال Supabase بعد.", 500);
  }

  let token = env.supabaseAnonKey;
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    token = data.session?.access_token ?? token;
  }

  let response: Response;
  try {
    response = await fetch(`${env.supabaseUrl}/functions/v1/${name}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: env.supabaseAnonKey,
        Authorization: `Bearer ${token}`,
        ...options.headers,
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AppError("network_error", "تعذر الاتصال بالإنترنت. تحققي من الاتصال وحاولي مرة أخرى.", 0);
  }

  let payload: Record<string, unknown> | null = null;
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    throw new AppError(
      (payload?.error as string) ?? "server_error",
      (payload?.message as string) ?? "تعذر إتمام العملية. حاولي مرة أخرى.",
      response.status,
      typeof payload?.retry_after === "number" ? payload.retry_after : undefined,
    );
  }

  return payload as T;
}

export async function verifyPinOnServer(pin: string): Promise<void> {
  try {
    await callEdge("auth-confirm-pin", { pin });
  } catch (error) {
    throw toAppError(error);
  }
}
