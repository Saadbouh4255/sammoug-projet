import type { SupabaseClient } from "npm:@supabase/supabase-js@2.120.0";
import { sha256Hex } from "./pin.ts";

export interface RateStatus {
  locked: boolean;
  retry_after: number;
}

function pepper(): string {
  return Deno.env.get("PHONE_HASH_PEPPER") ?? Deno.env.get("PIN_PEPPER") ?? "";
}

export async function rateKey(kind: string, value: string): Promise<string> {
  return `${kind}:${await sha256Hex(`${value}:${pepper()}`)}`;
}

export async function isLocked(admin: SupabaseClient, key: string): Promise<RateStatus> {
  const { data, error } = await admin.rpc("service_attempt_status", { p_key: key });
  if (error) throw error;
  const row = (data ?? {}) as Record<string, unknown>;
  return {
    locked: row.locked === true,
    retry_after: Number(row.retry_after ?? 0),
  };
}

export async function consumeAttempt(
  admin: SupabaseClient,
  key: string,
  maxAttempts: number,
  windowSeconds: number,
  lockSeconds: number,
): Promise<RateStatus> {
  const { data, error } = await admin.rpc("service_consume_attempt", {
    p_key: key,
    p_max_attempts: maxAttempts,
    p_window_seconds: windowSeconds,
    p_lock_seconds: lockSeconds,
  });
  if (error) throw error;
  const row = (data ?? {}) as Record<string, unknown>;
  return {
    locked: row.allowed !== true,
    retry_after: Number(row.retry_after ?? 0),
  };
}

export async function clearAttempts(admin: SupabaseClient, keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  const { error } = await admin.rpc("service_clear_attempts", { p_keys: keys });
  if (error) throw error;
}

export async function registerPinFailure(
  admin: SupabaseClient,
  userId: string,
): Promise<{ failed_attempts: number; locked_until: string | null }> {
  const { data, error } = await admin.rpc("service_register_failure", { p_user_id: userId });
  if (error) throw error;
  const row = (data ?? {}) as Record<string, unknown>;
  return {
    failed_attempts: Number(row.failed_attempts ?? 0),
    locked_until: (row.locked_until as string | null) ?? null,
  };
}

export async function clearPinFailures(admin: SupabaseClient, userId: string): Promise<void> {
  const { error } = await admin.rpc("service_clear_failures", { p_user_id: userId });
  if (error) throw error;
}
