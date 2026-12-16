export class AppError extends Error {
  code: string;
  status: number;
  retryAfter?: number;

  constructor(code: string, message: string, status = 400, retryAfter?: number) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export const SESSION_EXPIRED_EVENT = "caisse-sammouga:session-expired";

const CODE_MESSAGES: Record<string, string> = {
  not_allowed: "ليس لديك صلاحية لهذه العملية.",
  insufficient_funds: "المبلغ يتجاوز الرصيد المتاح في الصندوق.",
  invalid_amount: "يرجى إدخال مبلغ صحيح أكبر من صفر.",
  invalid_title: "يرجى كتابة عنوان واضح للمصروف.",
  invalid_financial_year: "العملية لا تخص السنة المالية النشطة.",
  reset_in_progress: "لا يمكن تسجيل عمليات مالية أثناء إغلاق السنة. حاولي بعد قليل.",
  member_not_found: "لم يتم العثور على المشتركة.",
  joined_after_month: "هذه المشتركة لم تنضم بعد إلى الصندوق في هذا الشهر.",
  contribution_not_found: "لم يتم العثور على المساهمة. ربما حُذفت من مسؤولة أخرى.",
  expense_not_found: "لم يتم العثور على المصروف. ربما حُذف من مسؤولة أخرى.",
  cannot_modify_self: "لا يمكنك تنفيذ هذه العملية على حسابك الشخصي.",
  cannot_modify_owner: "حساب المالكة محمي من التعطيل أو الرفض.",
  last_owner: "لا يمكن إزالة آخر حساب مالكة.",
  admin_not_found: "لم يتم العثور على حساب المسؤولة.",
  invalid_name: "الاسم غير صالح. أدخلي اسماً بين حرفين وستين حرفاً.",
  handling_note_required: "يرجى توضيح كيف تم التصرف في الرصيد المتبقي.",
  carry_decision_required: "يرجى اختيار مصير الرصيد المتبقي.",
  invalid_month: "الشهر المحدد غير صالح.",
  immutable_field: "لا يمكن تغيير السنة المالية أو منشئ العملية.",
  invalid_request: "طلب غير صالح.",
  server_config: "إعدادات الخادم غير مكتملة. يرجى التواصل مع إدارة الصندوق.",
  invalid_phone: "رقم الهاتف غير صالح.",
  invalid_pin: "الرمز السري يجب أن يتكون من 4 أرقام.",
  phone_taken: "رقم الهاتف مسجل بالفعل.",
  rate_limited: "تم إيقاف المحاولات مؤقتاً. حاولي بعد قليل.",
  account_locked: "تم إيقاف المحاولات مؤقتاً لحماية الحساب. حاولي بعد قليل.",
  invalid_credentials: "رقم الهاتف أو الرمز السري غير صحيح.",
  account_not_approved: "الحساب غير مفعل بعد. يرجى التواصل مع إدارة الصندوق.",
  invalid_reset_code: "رمز التحقق غير صالح أو انتهت صلاحيته.",
  network_error: "تعذر الاتصال بالإنترنت. تحققي من الاتصال وحاولي مرة أخرى.",
  missing_supabase_config: "لم يتم إعداد اتصال Supabase بعد. راجعي ملف README.",
  invalid_reset_code_expired: "انتهت صلاحية رمز التحقق. اطلبي رمزاً جديداً.",
  forbidden: "ليس لديك صلاحية للقيام بهذه العملية.",
  unauthorized: "انتهت الجلسة. يرجى تسجيل الدخول من جديد.",
};

const DB_HINTS: Array<[RegExp, string]> = [
  [/insufficient_funds/i, CODE_MESSAGES.insufficient_funds],
  [/invalid_amount/i, CODE_MESSAGES.invalid_amount],
  [/invalid_title/i, CODE_MESSAGES.invalid_title],
  [/invalid_financial_year/i, CODE_MESSAGES.invalid_financial_year],
  [/reset_in_progress/i, CODE_MESSAGES.reset_in_progress],
  [/member_not_found/i, CODE_MESSAGES.member_not_found],
  [/joined_after_month/i, CODE_MESSAGES.joined_after_month],
  [/contribution_not_found/i, CODE_MESSAGES.contribution_not_found],
  [/expense_not_found/i, CODE_MESSAGES.expense_not_found],
  [/cannot_modify_self/i, CODE_MESSAGES.cannot_modify_self],
  [/cannot_modify_owner/i, CODE_MESSAGES.cannot_modify_owner],
  [/last_owner/i, CODE_MESSAGES.last_owner],
  [/admin_not_found/i, CODE_MESSAGES.admin_not_found],
  [/handling_note_required/i, CODE_MESSAGES.handling_note_required],
  [/carry_decision_required/i, CODE_MESSAGES.carry_decision_required],
  [/immutable_field/i, CODE_MESSAGES.immutable_field],
  [/not_allowed/i, CODE_MESSAGES.not_allowed],
  [/permission denied/i, CODE_MESSAGES.not_allowed],
  [/row-level security/i, CODE_MESSAGES.not_allowed],
  [/members_phone_norm_uidx/i, "رقم الهاتف هذا مسجل مسبقًا"],
  [/members_name_norm_uidx/i, "هذا الاسم مسجل مسبقًا"],
  [/profiles_phone_key|members.*duplicate|duplicate key/i, "هذه البيانات مسجلة بالفعل."],
  [/JWT expired|invalid JWT|PGRST301/i, "انتهت الجلسة. يرجى تسجيل الدخول من جديد."],
];

export function toAppError(error: unknown, fallback = "تعذر إتمام العملية. حاولي مرة أخرى."): AppError {
  if (error instanceof AppError) return error;

  const raw = error as { message?: string; code?: string; status?: number; details?: string } | null;
  const text = `${raw?.message ?? ""} ${raw?.details ?? ""}`.trim();

  if (
    typeof navigator !== "undefined" &&
    navigator.onLine === false &&
    !text
  ) {
    return new AppError("network_error", CODE_MESSAGES.network_error, 0);
  }

  if (/Failed to fetch|NetworkError|Load failed|fetch/i.test(text)) {
    return new AppError("network_error", CODE_MESSAGES.network_error, 0);
  }

  if (/JWT expired|invalid JWT|PGRST301/i.test(text)) {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
    }
    return new AppError("session_expired", "انتهت الجلسة. يرجى تسجيل الدخول من جديد.", 401);
  }

  for (const [pattern, message] of DB_HINTS) {
    if (pattern.test(text)) {
      return new AppError("db_error", message, raw?.status ?? 400);
    }
  }

  if (raw?.code && CODE_MESSAGES[raw.code]) {
    return new AppError(raw.code, CODE_MESSAGES[raw.code], raw.status ?? 400);
  }

  if (raw?.message && /[\u0600-\u06ff]/.test(raw.message)) {
    return new AppError(raw.code ?? "error", raw.message, raw.status ?? 400);
  }

  return new AppError("error", fallback, raw?.status ?? 400);
}

export function errorMessage(error: unknown, fallback?: string): string {
  return toAppError(error, fallback).message;
}
