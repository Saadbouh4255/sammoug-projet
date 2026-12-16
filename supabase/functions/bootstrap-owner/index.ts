import { preflight } from "../_shared/cors.ts";
import { clientIp, fail, json, readJson, requirePost, serverError } from "../_shared/http.ts";
import { cleanText, normalizePhone, pinProblemMessage, toLatinDigits, validateNewPin } from "../_shared/validation.ts";
import { hashPin, secretMatches } from "../_shared/pin.ts";
import { adminClient } from "../_shared/supabase.ts";
import { bootstrapSecret, headerSecret, pinPepper } from "../_shared/config.ts";
import { consumeAttempt, isLocked, rateKey } from "../_shared/rateLimit.ts";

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
    const expectedSecret = bootstrapSecret();
    if (!pepper || !expectedSecret) {
      console.error("bootstrap secrets are not configured");
      return fail(req, "server_config", "إعدادات الخادم غير مكتملة.", 500);
    }

    const providedSecret = headerSecret(req, "x-bootstrap-secret");
    if (!providedSecret || !(await secretMatches(providedSecret, expectedSecret))) {
      return fail(req, "forbidden", "طلب غير مصرح به.", 403);
    }

    const admin = adminClient();
    const { data: ownerExists, error: ownerError } = await admin.rpc("service_has_owner");
    if (ownerError) throw ownerError;
    if (ownerExists === true) {
      return fail(req, "owner_exists", "يوجد حساب مالكة بالفعل. لا يمكن إنشاء حساب آخر.", 409);
    }

    const ipKey = await rateKey("bootstrap_ip", clientIp(req));
    const ipStatus = await isLocked(admin, ipKey);
    if (ipStatus.locked) {
      return fail(req, "rate_limited", "تم إيقاف المحاولات مؤقتاً.", 429, {
        retry_after: ipStatus.retry_after,
      });
    }
    const ipAttempt = await consumeAttempt(admin, ipKey, 5, 3600, 3600);
    if (ipAttempt.locked) {
      return fail(req, "rate_limited", "تم إيقاف المحاولات مؤقتاً.", 429, {
        retry_after: ipAttempt.retry_after,
      });
    }

    const body = await readJson(req);
    if (!body) return fail(req, "invalid_request", "طلب غير صالح.", 400);

    const fullName = cleanText(body.full_name, 2, 80);
    const phone = normalizePhone(body.phone);
    const pin = typeof body.pin === "string" ? toLatinDigits(body.pin).trim() : "";

    if (!fullName) return fail(req, "invalid_name", "يرجى إدخال اسم المالكة الكامل.", 400);
    if (!phone) return fail(req, "invalid_phone", "رقم الهاتف غير صالح.", 400);
    const pinProblem = validateNewPin(pin);
    if (pinProblem) return fail(req, "weak_pin", pinProblemMessage(pinProblem), 400);
    if (body.pin_confirm !== pin) {
      return fail(req, "pin_mismatch", "الرمزان السريان غير متطابقين.", 400);
    }

    const { data: existing, error: lookupError } = await admin
      .from("profiles")
      .select("id")
      .eq("phone", phone)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (existing) {
      return fail(req, "phone_taken", "رقم الهاتف مستخدم بالفعل.", 409);
    }

    const pinHash = await hashPin(pin, pepper);
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: `${crypto.randomUUID()}@members.sandouq.app`,
      password: randomPassword(),
      email_confirm: true,
    });
    if (createError || !created.user) {
      console.error("bootstrap createUser failed:", createError?.message);
      return fail(req, "server_error", "تعذر إنشاء حساب المالكة.", 500);
    }

    const userId = created.user.id;

    try {
      const { error: profileError } = await admin.from("profiles").insert({
        id: userId,
        full_name: fullName,
        phone,
        role: "owner",
        status: "approved",
      });
      if (profileError) throw profileError;

      // Also register the owner as a fund member so she can contribute.
      // Link to an existing member with this phone instead of duplicating it.
      const { data: existingMember } = await admin
        .from("members")
        .select("id")
        .eq("phone", phone)
        .maybeSingle();
      if (existingMember) {
        const { error: linkError } = await admin
          .from("profiles")
          .update({ member_id: existingMember.id })
          .eq("id", userId);
        if (linkError) throw linkError;
      } else {
        const { error: memberError } = await admin.from("members").insert({
          id: userId,
          full_name: fullName,
          phone,
          is_active: true,
        });
        if (memberError && !memberError.message.includes("members_phone_norm_uidx")) throw memberError;
        if (!memberError) {
          const { error: linkError } = await admin
            .from("profiles")
            .update({ member_id: userId })
            .eq("id", userId);
          if (linkError) throw linkError;
        }
      }

      const { error: credentialsError } = await admin.rpc("service_create_credentials", {
        p_user_id: userId,
        p_pin_hash: pinHash.pin_hash,
        p_pin_salt: pinHash.pin_salt,
      });
      if (credentialsError) throw credentialsError;
    } catch (error) {
      await admin.auth.admin.deleteUser(userId).catch(() => undefined);
      throw error;
    }

    const { error: auditError } = await admin.from("audit_logs").insert({
      administrator_id: userId,
      action: "owner_bootstrapped",
      entity_type: "profile",
      entity_id: userId,
      new_values: { full_name: fullName, phone },
    });
    if (auditError) console.error("bootstrap audit failed:", auditError.message);

    return json(req, {
      ok: true,
      owner: { id: userId, full_name: fullName, phone },
      message: "تم إنشاء حساب المالكة. احذفي المفتاح السري للتهيئة من إعدادات Supabase.",
    }, 201);
  } catch (error) {
    return serverError(req, error);
  }
});
