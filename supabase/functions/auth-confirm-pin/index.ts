import { preflight } from "../_shared/cors.ts";
import { clientIp, fail, json, readJson, requirePost, serverError } from "../_shared/http.ts";
import { toLatinDigits } from "../_shared/validation.ts";
import { verifyPin } from "../_shared/pin.ts";
import { adminClient, getProfile, requireUser } from "../_shared/supabase.ts";
import { pinPepper } from "../_shared/config.ts";
import {
  clearAttempts,
  clearPinFailures,
  consumeAttempt,
  isLocked,
  rateKey,
  registerPinFailure,
} from "../_shared/rateLimit.ts";

interface CredentialsRecord {
  user_id: string;
  phone: string;
  pin_hash: string;
  locked_until: string | null;
}

const INVALID_MESSAGE = "الرمز السري غير صحيح.";
const LOCKED_MESSAGE = "تم إيقاف المحاولات مؤقتاً. حاولي بعد قليل.";

Deno.serve(async (req) => {
  const options = preflight(req);
  if (options) return options;
  const notPost = requirePost(req);
  if (notPost) return notPost;

  try {
    const pepper = pinPepper();
    if (!pepper) return fail(req, "server_config", "إعدادات الخادم غير مكتملة.", 500);

    const admin = adminClient();
    const user = await requireUser(admin, req);
    if (!user) return fail(req, "unauthorized", "انتهت الجلسة. يرجى تسجيل الدخول من جديد.", 401);

    const profile = await getProfile(admin, user.id);
    if (!profile || profile.status !== "approved" || profile.role !== "owner") {
      return fail(req, "forbidden", "هذه العملية متاحة لمالكة الصندوق فقط.", 403);
    }

    const body = await readJson(req);
    const pin = typeof body?.pin === "string" ? toLatinDigits(body.pin).trim() : "";
    if (!/^\d{4}$/.test(pin)) {
      return fail(req, "invalid_pin", "الرمز السري يجب أن يتكون من 4 أرقام.", 400);
    }

    const ipKey = await rateKey("confirm_ip", clientIp(req));
    const userKey = await rateKey("confirm_user", user.id);
    const [ipStatus, userStatus] = await Promise.all([
      isLocked(admin, ipKey),
      isLocked(admin, userKey),
    ]);
    if (ipStatus.locked || userStatus.locked) {
      return fail(req, "rate_limited", LOCKED_MESSAGE, 429, {
        retry_after: Math.max(ipStatus.retry_after, userStatus.retry_after),
      });
    }

    const { data: credentialsData, error: credentialsError } = await admin.rpc(
      "service_get_credentials",
      { p_phone: profile.phone },
    );
    if (credentialsError) throw credentialsError;
    const credentials = (credentialsData ?? null) as CredentialsRecord | null;
    if (!credentials) {
      console.error("owner credentials missing");
      return fail(req, "server_error", "تعذر التحقق. يرجى التواصل مع الدعم.", 500);
    }

    if (credentials.locked_until && new Date(credentials.locked_until) > new Date()) {
      return fail(req, "account_locked", LOCKED_MESSAGE, 429, { retry_after: 900 });
    }

    const valid = await verifyPin(pin, credentials.pin_hash, pepper);
    if (!valid) {
      const [failure, userAttempt, ipAttempt] = await Promise.all([
        registerPinFailure(admin, user.id),
        consumeAttempt(admin, userKey, 4, 900, 900),
        consumeAttempt(admin, ipKey, 19, 900, 900),
      ]);
      const locked = failure.failed_attempts >= 5 || userAttempt.locked || ipAttempt.locked;
      return fail(req, "invalid_pin", INVALID_MESSAGE, 401, locked ? { retry_after: 900 } : {});
    }

    await Promise.all([
      clearPinFailures(admin, user.id),
      clearAttempts(admin, [userKey, ipKey]),
    ]);

    return json(req, { ok: true });
  } catch (error) {
    return serverError(req, error);
  }
});
