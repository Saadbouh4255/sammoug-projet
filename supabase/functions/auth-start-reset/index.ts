import { preflight } from "../_shared/cors.ts";
import { fail, json, readJson, requirePost, serverError } from "../_shared/http.ts";
import { adminClient, getProfile, requireUser } from "../_shared/supabase.ts";
import { generateResetCode, hashResetCode } from "../_shared/pin.ts";
import { pinPepper } from "../_shared/config.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  const options = preflight(req);
  if (options) return options;
  const notPost = requirePost(req);
  if (notPost) return notPost;

  try {
    const pepper = pinPepper();
    if (!pepper) {
      return fail(req, "server_config", "إعدادات الخادم غير مكتملة.", 500);
    }

    const admin = adminClient();
    const user = await requireUser(admin, req);
    if (!user) return fail(req, "unauthorized", "انتهت الجلسة. يرجى تسجيل الدخول من جديد.", 401);

    const caller = await getProfile(admin, user.id);
    if (!caller || caller.status !== "approved" || caller.role !== "owner") {
      return fail(req, "forbidden", "هذه العملية متاحة لمالكة الصندوق فقط.", 403);
    }

    const body = await readJson(req);
    if (!body || typeof body.user_id !== "string" || !UUID_RE.test(body.user_id)) {
      return fail(req, "invalid_request", "طلب غير صالح.", 400);
    }

    if (body.user_id === user.id) {
      return fail(
        req,
        "cannot_reset_self",
        "لا يمكن إعادة تعيين رمزك من هنا. استخدمي مسار استعادة حساب المالكة.",
        400,
      );
    }

    const { data: target, error: targetError } = await admin
      .from("profiles")
      .select("id, full_name, role, status")
      .eq("id", body.user_id)
      .maybeSingle();
    if (targetError) throw targetError;
    if (!target) return fail(req, "admin_not_found", "لم يتم العثور على الحساب.", 404);
    if (target.role === "owner") {
      return fail(req, "cannot_reset_owner", "استخدمي مسار استعادة حساب المالكة.", 400);
    }

    const code = generateResetCode();
    const codeHash = await hashResetCode(code, pepper);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    const { error: setError } = await admin.rpc("service_set_reset_code", {
      p_user_id: target.id,
      p_code_hash: codeHash,
      p_expires_at: expiresAt,
    });
    if (setError) throw setError;

    const { error: auditError } = await admin.from("audit_logs").insert({
      administrator_id: user.id,
      action: "pin_reset_started",
      entity_type: "profile",
      entity_id: target.id,
      new_values: { expires_at: expiresAt },
    });
    if (auditError) console.error("reset audit failed:", auditError.message);

    return json(req, {
      ok: true,
      code,
      expires_at: expiresAt,
      full_name: target.full_name,
      message: "تم إنشاء رمز إعادة تعيين صالح لمدة 30 دقيقة. سلّميه للمسؤولة بشكل آمن.",
    });
  } catch (error) {
    return serverError(req, error);
  }
});
