import { preflight } from "../_shared/cors.ts";
import { clientIp, fail, json, readJson, requirePost, serverError } from "../_shared/http.ts";
import { normalizePhone, pinProblemMessage, toLatinDigits, validateNewPin } from "../_shared/validation.ts";
import { hashPin, secretMatches } from "../_shared/pin.ts";
import { adminClient } from "../_shared/supabase.ts";
import { headerSecret, ownerRecoverySecret, pinPepper } from "../_shared/config.ts";
import {
  clearAttempts,
  consumeAttempt,
  isLocked,
  rateKey,
} from "../_shared/rateLimit.ts";

interface CredentialsRecord {
  user_id: string;
  full_name: string;
  phone: string;
  role: string;
  pin_hash: string;
}

Deno.serve(async (req) => {
  const options = preflight(req);
  if (options) return options;
  const notPost = requirePost(req);
  if (notPost) return notPost;

  try {
    const pepper = pinPepper();
    const expectedSecret = ownerRecoverySecret();
    if (!pepper || !expectedSecret) {
      console.error("owner recovery secrets are not configured");
      return fail(req, "server_config", "إعدادات الخادم غير مكتملة.", 500);
    }

    const providedSecret = headerSecret(req, "x-recovery-secret");
    if (!providedSecret || !(await secretMatches(providedSecret, expectedSecret))) {
      return fail(req, "forbidden", "طلب غير مصرح به.", 403);
    }

    const admin = adminClient();
    const ipKey = await rateKey("recovery_ip", clientIp(req));
    const ipStatus = await isLocked(admin, ipKey);
    if (ipStatus.locked) {
      return fail(req, "rate_limited", "تم إيقاف المحاولات مؤقتاً.", 429, {
        retry_after: ipStatus.retry_after,
      });
    }
    const ipAttempt = await consumeAttempt(admin, ipKey, 10, 3600, 3600);
    if (ipAttempt.locked) {
      return fail(req, "rate_limited", "تم إيقاف المحاولات مؤقتاً.", 429, {
        retry_after: ipAttempt.retry_after,
      });
    }

    const body = await readJson(req);
    if (!body) return fail(req, "invalid_request", "طلب غير صالح.", 400);

    const phone = normalizePhone(body.phone);
    const newPin = typeof body.new_pin === "string" ? toLatinDigits(body.new_pin).trim() : "";

    if (!phone) return fail(req, "invalid_phone", "رقم الهاتف غير صالح.", 400);
    const pinProblem = validateNewPin(newPin);
    if (pinProblem) return fail(req, "weak_pin", pinProblemMessage(pinProblem), 400);
    if (body.pin_confirm !== newPin) {
      return fail(req, "pin_mismatch", "الرمزان السريان غير متطابقين.", 400);
    }

    const { data: credentialsData, error: credentialsError } = await admin.rpc(
      "service_get_credentials",
      { p_phone: phone },
    );
    if (credentialsError) throw credentialsError;
    const credentials = (credentialsData ?? null) as CredentialsRecord | null;

    if (!credentials || credentials.role !== "owner") {
      return fail(req, "owner_not_found", "لا يوجد حساب مالكة بهذا الرقم.", 404);
    }

    const pinHash = await hashPin(newPin, pepper);
    const { error: setError } = await admin.rpc("service_create_credentials", {
      p_user_id: credentials.user_id,
      p_pin_hash: pinHash.pin_hash,
      p_pin_salt: pinHash.pin_salt,
    });
    if (setError) throw setError;

    const { error: profileError } = await admin
      .from("profiles")
      .update({ status: "approved", role: "owner" })
      .eq("id", credentials.user_id);
    if (profileError) throw profileError;

    await clearAttempts(admin, [ipKey]);

    const { error: auditError } = await admin.from("audit_logs").insert({
      administrator_id: credentials.user_id,
      action: "owner_recovery",
      entity_type: "profile",
      entity_id: credentials.user_id,
      new_values: { method: "operator_recovery_secret" },
    });
    if (auditError) console.error("recovery audit failed:", auditError.message);

    return json(req, {
      ok: true,
      message: "تمت استعادة حساب المالكة وتعيين رمز سري جديد. غيّري المفتاح السري للاستعادة بعد ذلك.",
    });
  } catch (error) {
    return serverError(req, error);
  }
});
