import { preflight } from "../_shared/cors.ts";
import { clientIp, fail, json, readJson, requirePost, serverError } from "../_shared/http.ts";
import { normalizePhone, pinProblemMessage, toLatinDigits, validateNewPin } from "../_shared/validation.ts";
import { hashPin, hashResetCode, safeEqualStrings } from "../_shared/pin.ts";
import { adminClient } from "../_shared/supabase.ts";
import { pinPepper } from "../_shared/config.ts";
import {
  clearAttempts,
  consumeAttempt,
  isLocked,
  rateKey,
  registerPinFailure,
} from "../_shared/rateLimit.ts";

interface CredentialsRecord {
  user_id: string;
  full_name: string;
  phone: string;
  status: string;
  pin_hash: string;
  reset_code_hash: string | null;
  reset_code_expires_at: string | null;
  locked_until: string | null;
}

const INVALID_MESSAGE = "رمز التحقق غير صالح أو انتهت صلاحيته. اطلبي رمزاً جديداً من الإدارة.";
const LOCKED_MESSAGE = "تم إيقاف المحاولات مؤقتاً. حاولي بعد قليل واطلبي رمزاً جديداً.";

Deno.serve(async (req) => {
  const options = preflight(req);
  if (options) return options;
  const notPost = requirePost(req);
  if (notPost) return notPost;

  try {
    const pepper = pinPepper();
    if (!pepper) return fail(req, "server_config", "إعدادات الخادم غير مكتملة.", 500);

    const admin = adminClient();
    const ipKey = await rateKey("reset_ip", clientIp(req));
    const ipStatus = await isLocked(admin, ipKey);
    if (ipStatus.locked) {
      return fail(req, "rate_limited", LOCKED_MESSAGE, 429, { retry_after: ipStatus.retry_after });
    }

    const body = await readJson(req);
    if (!body) return fail(req, "invalid_request", "طلب غير صالح.", 400);

    const phone = normalizePhone(body.phone);
    const code = typeof body.code === "string" ? toLatinDigits(body.code).trim() : "";
    const newPin = typeof body.new_pin === "string" ? toLatinDigits(body.new_pin).trim() : "";

    if (!phone) return fail(req, "invalid_phone", "رقم الهاتف غير صالح.", 400);
    if (!/^\d{6}$/.test(code)) return fail(req, "invalid_code", INVALID_MESSAGE, 400);
    const pinProblem = validateNewPin(newPin);
    if (pinProblem) return fail(req, "weak_pin", pinProblemMessage(pinProblem), 400);
    if (body.pin_confirm !== newPin) {
      return fail(req, "pin_mismatch", "الرمزان السريان غير متطابقين.", 400);
    }

    const phoneKey = await rateKey("reset_phone", phone);
    const phoneStatus = await isLocked(admin, phoneKey);
    if (phoneStatus.locked) {
      return fail(req, "rate_limited", LOCKED_MESSAGE, 429, {
        retry_after: phoneStatus.retry_after,
      });
    }

    const { data: credentialsData, error: credentialsError } = await admin.rpc(
      "service_get_credentials",
      { p_phone: phone },
    );
    if (credentialsError) throw credentialsError;
    const credentials = (credentialsData ?? null) as CredentialsRecord | null;

    const invalidAttempt = async (): Promise<Response> => {
      if (credentials) {
        await registerPinFailure(admin, credentials.user_id).catch(() => undefined);
      }
      const [phoneAttempt, ipAttempt] = await Promise.all([
        consumeAttempt(admin, phoneKey, 4, 900, 900),
        consumeAttempt(admin, ipKey, 19, 900, 900),
      ]);
      const locked = phoneAttempt.locked || ipAttempt.locked;
      return fail(req, "invalid_reset_code", INVALID_MESSAGE, 401, locked
        ? { retry_after: 900 }
        : {});
    };

    if (!credentials) return invalidAttempt();

    if (credentials.locked_until && new Date(credentials.locked_until) > new Date()) {
      return fail(req, "account_locked", LOCKED_MESSAGE, 429, { retry_after: 900 });
    }

    if (!credentials.reset_code_hash || !credentials.reset_code_expires_at) {
      return invalidAttempt();
    }
    if (new Date(credentials.reset_code_expires_at) <= new Date()) {
      return invalidAttempt();
    }

    const providedHash = await hashResetCode(code, pepper);
    if (!safeEqualStrings(providedHash, credentials.reset_code_hash)) {
      return invalidAttempt();
    }

    const pinHash = await hashPin(newPin, pepper);
    const { error: setError } = await admin.rpc("service_set_pin", {
      p_user_id: credentials.user_id,
      p_pin_hash: pinHash.pin_hash,
      p_pin_salt: pinHash.pin_salt,
    });
    if (setError) throw setError;

    await clearAttempts(admin, [phoneKey, ipKey]);

    const { error: auditError } = await admin.from("audit_logs").insert({
      administrator_id: credentials.user_id,
      action: "pin_reset_completed",
      entity_type: "profile",
      entity_id: credentials.user_id,
      new_values: { method: "owner_assisted_code" },
    });
    if (auditError) console.error("reset audit failed:", auditError.message);

    return json(req, {
      ok: true,
      message: "تم تعيين رمز سري جديد بنجاح. يمكنك تسجيل الدخول الآن.",
    });
  } catch (error) {
    return serverError(req, error);
  }
});
