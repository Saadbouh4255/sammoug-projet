import { preflight } from "../_shared/cors.ts";
import { clientIp, fail, json, readJson, requirePost, serverError } from "../_shared/http.ts";
import { normalizePhone, toLatinDigits } from "../_shared/validation.ts";
import { verifyDummy, verifyPin } from "../_shared/pin.ts";
import { adminClient } from "../_shared/supabase.ts";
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
  full_name: string;
  phone: string;
  role: "owner" | "admin";
  status: "pending" | "approved" | "disabled" | "rejected";
  pin_hash: string;
  pin_salt: string;
  failed_attempts: number;
  locked_until: string | null;
}

const INVALID_MESSAGE = "رقم الهاتف أو الرمز السري غير صحيح.";
const LOCKED_MESSAGE = "تم إيقاف المحاولات مؤقتاً لحماية الحساب. حاولي بعد قليل.";

function statusMessage(status: CredentialsRecord["status"]): string {
  switch (status) {
    case "pending":
      return "حسابك قيد المراجعة بانتظار موافقة إدارة الصندوق.";
    case "disabled":
      return "تم إيقاف حسابك. يرجى التواصل مع إدارة الصندوق.";
    case "rejected":
      return "لم تتم الموافقة على طلب حسابك. يرجى التواصل مع إدارة الصندوق.";
    default:
      return "";
  }
}

Deno.serve(async (req) => {
  const options = preflight(req);
  if (options) return options;
  const notPost = requirePost(req);
  if (notPost) return notPost;

  try {
    const pepper = pinPepper();
    if (!pepper) {
      console.error("PIN_PEPPER is missing or shorter than 32 characters");
      return fail(req, "server_config", "إعدادات الخادم غير مكتملة. يرجى التواصل مع إدارة الصندوق.", 500);
    }

    const body = await readJson(req);
    if (!body) return fail(req, "invalid_request", "طلب غير صالح.", 400);

    const phone = normalizePhone(body.phone);
    const pin = typeof body.pin === "string" ? toLatinDigits(body.pin).trim() : "";

    if (!phone) return fail(req, "invalid_phone", "رقم الهاتف غير صالح.", 400);
    if (!/^\d{4}$/.test(pin)) {
      return fail(req, "invalid_pin", "الرمز السري يجب أن يتكون من 4 أرقام.", 400);
    }

    const admin = adminClient();
    const ip = clientIp(req);
    const phoneKey = await rateKey("login_phone", phone);
    const ipKey = await rateKey("login_ip", ip);

    const [phoneStatus, ipStatus] = await Promise.all([
      isLocked(admin, phoneKey),
      isLocked(admin, ipKey),
    ]);
    if (phoneStatus.locked || ipStatus.locked) {
      return fail(req, "rate_limited", LOCKED_MESSAGE, 429, {
        retry_after: Math.max(phoneStatus.retry_after, ipStatus.retry_after),
      });
    }

    const { data: credentialsData, error: credentialsError } = await admin.rpc(
      "service_get_credentials",
      { p_phone: phone },
    );
    if (credentialsError) throw credentialsError;
    const credentials = (credentialsData ?? null) as CredentialsRecord | null;

    if (credentials?.locked_until && new Date(credentials.locked_until) > new Date()) {
      return fail(req, "account_locked", LOCKED_MESSAGE, 429, { retry_after: 900 });
    }

    let valid = false;
    if (credentials) {
      valid = await verifyPin(pin, credentials.pin_hash, pepper);
    } else {
      await verifyDummy(pin, pepper);
    }

    if (!credentials || !valid) {
      const [, phoneAttempt, ipAttempt] = await Promise.all([
        credentials ? registerPinFailure(admin, credentials.user_id) : Promise.resolve(null),
        consumeAttempt(admin, phoneKey, 4, 900, 900),
        consumeAttempt(admin, ipKey, 19, 900, 900),
      ]);
      const locked =
        (phoneAttempt && phoneAttempt.locked) ||
        (ipAttempt && ipAttempt.locked) ||
        Boolean(credentials?.locked_until && new Date(credentials.locked_until) > new Date());
      return fail(req, "invalid_credentials", INVALID_MESSAGE, 401, locked
        ? { retry_after: 900 }
        : {});
    }

    await Promise.all([
      clearPinFailures(admin, credentials.user_id),
      clearAttempts(admin, [phoneKey, ipKey]),
    ]);

    if (credentials.status !== "approved") {
      return fail(req, "account_not_approved", statusMessage(credentials.status), 403);
    }

    const { data: userData, error: userError } = await admin.auth.admin.getUserById(
      credentials.user_id,
    );
    if (userError || !userData.user?.email) {
      console.error("getUserById failed:", userError?.message);
      return fail(req, "server_error", "تعذر بدء الجلسة. حاولي مرة أخرى بعد قليل.", 500);
    }

    const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email: userData.user.email,
    });
    const tokenHash = linkData?.properties?.hashed_token;
    if (linkError || !tokenHash) {
      console.error("generateLink failed:", linkError?.message);
      return fail(req, "server_error", "تعذر بدء الجلسة. حاولي مرة أخرى بعد قليل.", 500);
    }

    return json(req, { ok: true, token_hash: tokenHash });
  } catch (error) {
    return serverError(req, error);
  }
});
