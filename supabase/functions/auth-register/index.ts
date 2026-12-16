import { preflight } from "../_shared/cors.ts";
import { clientIp, fail, readJson, requirePost, serverError, json } from "../_shared/http.ts";
import { cleanText, normalizePhone, pinProblemMessage, validateNewPin } from "../_shared/validation.ts";
import { hashPin } from "../_shared/pin.ts";
import { adminClient } from "../_shared/supabase.ts";
import { pinPepper } from "../_shared/config.ts";
import { consumeAttempt, isLocked, rateKey } from "../_shared/rateLimit.ts";

const SUCCESS_MESSAGE =
  "تم إنشاء حسابك بنجاح. يرجى انتظار موافقة إدارة الصندوق.";

function randomPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes).map((byte) => byte.toString(16).padStart(2, "0")).join("");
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

    const admin = adminClient();
    const ipKey = await rateKey("register_ip", clientIp(req));
    const ipStatus = await isLocked(admin, ipKey);
    if (ipStatus.locked) {
      return fail(req, "rate_limited", "تم إيقاف المحاولات مؤقتاً. حاولي لاحقاً.", 429, {
        retry_after: ipStatus.retry_after,
      });
    }
    const ipAttempt = await consumeAttempt(admin, ipKey, 8, 3600, 3600);
    if (ipAttempt.locked) {
      return fail(req, "rate_limited", "تم إيقاف المحاولات مؤقتاً. حاولي لاحقاً.", 429, {
        retry_after: ipAttempt.retry_after,
      });
    }

    const body = await readJson(req);
    if (!body) return fail(req, "invalid_request", "طلب غير صالح.", 400);

    const fullName = cleanText(body.full_name, 2, 80);
    if (!fullName) {
      return fail(req, "invalid_name", "يرجى إدخال الاسم الكامل (حرفان على الأقل).", 400);
    }

    const phone = normalizePhone(body.phone);
    if (!phone) {
      return fail(req, "invalid_phone", "رقم الهاتف غير صالح. أدخلي رقماً من 8 إلى 15 خانة.", 400);
    }

    const pinProblem = validateNewPin(body.pin);
    if (pinProblem) {
      return fail(req, "weak_pin", pinProblemMessage(pinProblem), 400);
    }

    if (typeof body.pin_confirm !== "string" || body.pin_confirm !== body.pin) {
      return fail(req, "pin_mismatch", "الرمزان السريان غير متطابقين.", 400);
    }

    if (body.pin !== body.pin.trim()) {
      return fail(req, "invalid_pin", "الرمز السري يجب أن يتكون من 4 أرقام.", 400);
    }

    const { data: existing, error: lookupError } = await admin
      .from("profiles")
      .select("id")
      .eq("phone", phone)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (existing) {
      return fail(req, "phone_taken", "رقم الهاتف مسجل بالفعل. جرّبي تسجيل الدخول.", 409);
    }

    // If this phone already belongs to a fund member, link the pending
    // account to that existing member record (no duplicate will be created
    // on approval; the member's id, name and history stay untouched). This
    // grants nothing by itself: the account stays pending until an approved
    // administrator verifies and approves it.
    const { data: existingMember, error: memberLookupError } = await admin
      .from("members")
      .select("id")
      .eq("phone", phone)
      .maybeSingle();
    if (memberLookupError) throw memberLookupError;
    const linkedMemberId: string | null = existingMember?.id ?? null;

    const pinHash = await hashPin(body.pin as string, pepper);
    const internalEmail = `${crypto.randomUUID()}@members.sandouq.app`;

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: internalEmail,
      password: randomPassword(),
      email_confirm: true,
    });
    if (createError || !created.user) {
      console.error("createUser failed:", createError?.message);
      return fail(req, "server_error", "تعذر إنشاء الحساب. حاولي مرة أخرى بعد قليل.", 500);
    }

    const userId = created.user.id;

    try {
      const { error: profileError } = await admin.from("profiles").insert({
        id: userId,
        full_name: fullName,
        phone,
        role: "admin",
        status: "pending",
        ...(linkedMemberId ? { member_id: linkedMemberId } : {}),
      });
      if (profileError) throw profileError;

      const { error: credentialsError } = await admin.rpc("service_create_credentials", {
        p_user_id: userId,
        p_pin_hash: pinHash.pin_hash,
        p_pin_salt: pinHash.pin_salt,
      });
      if (credentialsError) throw credentialsError;
    } catch (error) {
      await admin.auth.admin.deleteUser(userId).catch(() => undefined);
      const message = error instanceof Error ? error.message : "";
      if (message.includes("profiles_phone_key")) {
        return fail(req, "phone_taken", "رقم الهاتف مسجل بالفعل. جرّبي تسجيل الدخول.", 409);
      }
      throw error;
    }

    const { error: auditError } = await admin.from("audit_logs").insert({
      administrator_id: null,
      action: "admin_registered",
      entity_type: "profile",
      entity_id: userId,
      new_values: { full_name: fullName, phone, status: "pending", member_id: linkedMemberId },
    });
    if (auditError) console.error("registration audit failed:", auditError.message);

    return json(req, { ok: true, message: SUCCESS_MESSAGE }, 201);
  } catch (error) {
    return serverError(req, error);
  }
});
