import { useEffect, useState } from "react";
import {
  ArrowLeftRight,
  CheckCircle2,
  Download,
  Lock,
  ShieldCheck,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { PinInput } from "@/components/ui/PinInput";
import { Field, Textarea } from "@/components/ui/Field";
import { useToast } from "@/contexts/ToastContext";
import { buildAnnualBackup, closeFinancialYear } from "@/services/api";
import { verifyPinOnServer } from "@/lib/edge";
import { errorMessage } from "@/lib/errors";
import { downloadJson } from "@/lib/download";
import { formatMoney } from "@/lib/format";
import type { CloseYearResult, DashboardData, FundSettings } from "@/types";

type Step = "review" | "pin" | "done";

interface AnnualCloseSheetProps {
  open: boolean;
  onClose: () => void;
  settings: FundSettings;
  dashboard: DashboardData;
  onClosed: () => void;
}

export function AnnualCloseSheet({
  open,
  onClose,
  settings,
  dashboard,
  onClosed,
}: AnnualCloseSheetProps) {
  const toast = useToast();
  const [step, setStep] = useState<Step>("review");
  const [carry, setCarry] = useState(true);
  const [note, setNote] = useState("");
  const [backupDone, setBackupDone] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CloseYearResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep("review");
    setCarry(true);
    setNote("");
    setBackupDone(false);
    setBackupBusy(false);
    setPin("");
    setBusy(false);
    setError(null);
    setResult(null);
  }, [open]);

  const advanceMinor = dashboard.advance_contributions_minor ?? 0;
  // Carry basis excludes next-year advance payments (they stay recorded for
  // the new year; including them here would count them twice).
  const closingBalance = dashboard.available_balance_minor - advanceMinor;
  const closedYear = settings.active_financial_year;
  const newYear = closedYear + 1;
  const noteRequired = !carry && closingBalance !== 0;

  const downloadBackup = async () => {
    setError(null);
    setBackupBusy(true);
    try {
      const backup = await buildAnnualBackup(settings, dashboard);
      downloadJson(`sandouq-backup-${closedYear}.json`, backup);
      setBackupDone(true);
      toast.success("تم تنزيل النسخة الاحتياطية. احتفظي بها في مكان آمن.");
    } catch (backupError) {
      setError(errorMessage(backupError, "تعذر إنشاء النسخة الاحتياطية."));
    } finally {
      setBackupBusy(false);
    }
  };

  const goToPin = () => {
    setError(null);
    if (!backupDone) {
      setError("يجب تنزيل النسخة الاحتياطية قبل إغلاق السنة.");
      return;
    }
    if (noteRequired && note.trim().length < 10) {
      setError("يرجى توضيح كيف تم التصرف في الرصيد المتبقي (10 أحرف على الأقل).");
      return;
    }
    setStep("pin");
  };

  const confirmClose = async () => {
    setError(null);
    if (pin.length !== 4) {
      setError("أدخلي الرمز السري المكوّن من 4 أرقام.");
      return;
    }
    setBusy(true);
    try {
      await verifyPinOnServer(pin);
      const closed = await closeFinancialYear(carry, note.trim() || null);
      setResult(closed);
      setStep("done");
      setPin("");
      onClosed();
      toast.success("تم إغلاق السنة المالية بنجاح.");
    } catch (closeError) {
      setError(errorMessage(closeError));
    } finally {
      setBusy(false);
    }
  };

  const closeSafely = () => {
    if (busy) return;
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={closeSafely}
      title={step === "done" ? "تم إغلاق السنة المالية" : "إغلاق السنة المالية"}
      subtitle={
        step === "done"
          ? undefined
          : `السنة الحالية ${closedYear} — لا يمكن التراجع عن هذه العملية.`
      }
      hideClose={busy}
      footer={
        step === "done" ? (
          <Button fullWidth onClick={onClose}>
            تم
          </Button>
        ) : step === "pin" ? (
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={() => setStep("review")} disabled={busy}>
              رجوع
            </Button>
            <Button variant="danger" onClick={() => void confirmClose()} loading={busy}>
              تأكيد الإغلاق
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={closeSafely} disabled={busy}>
              إلغاء
            </Button>
            <Button onClick={goToPin} disabled={!backupDone}>
              متابعة
            </Button>
          </div>
        )
      }
    >
      {step === "review" ? (
        <div className="space-y-4">
          <div className="rounded-3xl bg-gradient-to-br from-forest to-forest-deep p-5 text-white">
            <div className="flex items-center gap-2 text-[11px] font-bold text-white/60">
              <Wallet size={15} aria-hidden />
              الرصيد الختامي للسنة {closedYear}
            </div>
            <p className="amount mt-2 text-[28px] font-extrabold leading-9">
              {formatMoney(closingBalance)}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-3 text-[11px] text-white/70">
              <span>المساهمات: {formatMoney(dashboard.total_contributions_minor - advanceMinor)}</span>
              <span>المصروفات: {formatMoney(dashboard.total_expenses_minor)}</span>
            </div>
            {advanceMinor > 0 ? (
              <p className="amount mt-2 text-[11px] font-semibold text-white/60">
                منها مقدمًا للسنة القادمة {closedYear + 1}: {formatMoney(advanceMinor)} — تبقى مسجلة
                وتُحتسب في السنة الجديدة ولا تُرحَّل كرصيد افتتاحي.
              </p>
            ) : null}
          </div>

          <div className="rounded-2xl border border-warning/25 bg-[#fbf3e6] px-4 py-3">
            <p className="flex items-start gap-2 text-[12px] font-semibold leading-6 text-[#7a5322]">
              <TriangleAlert size={17} className="mt-0.5 shrink-0" aria-hidden />
              سيتم حذف مساهمات ومصروفات السنة {closedYear} بعد إنشاء النسخة الاحتياطية. تبقى
              المشتركات والمسؤولات وإعدادات الصندوق كما هي.
              {advanceMinor > 0
                ? ` وتبقى المساهمات المقدمة للسنة ${closedYear + 1} مسجلة كما هي.`
                : ""}
            </p>
          </div>

          <section className="card-surface rounded-2xl p-4">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gold-soft text-[#846432]">
                <Download size={18} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[13.5px] font-extrabold text-ink">1. النسخة الاحتياطية</h3>
                <p className="mt-0.5 text-[11.5px] leading-5 text-muted">
                  ملف JSON يشمل المشتركات والمساهمات والمصروفات والأرصدة لهذه السنة.
                </p>
                <Button
                  size="sm"
                  variant={backupDone ? "secondary" : "outline"}
                  className="mt-2.5"
                  onClick={() => void downloadBackup()}
                  loading={backupBusy}
                >
                  {backupDone ? <CheckCircle2 size={15} aria-hidden /> : <Download size={15} aria-hidden />}
                  {backupDone ? "تم تنزيل النسخة — تنزيل مرة أخرى" : "تنزيل النسخة الاحتياطية"}
                </Button>
              </div>
            </div>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-[13.5px] font-extrabold text-ink">2. مصير الرصيد المتبقي</h3>
            <button
              type="button"
              onClick={() => setCarry(true)}
              className={`flex w-full items-start gap-3 rounded-2xl border p-3.5 text-start transition ${
                carry ? "border-forest/35 bg-sage-soft/45" : "border-ink/10 bg-white hover:border-forest/20"
              }`}
              aria-pressed={carry}
            >
              <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-white text-forest">
                <ArrowLeftRight size={17} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-extrabold text-ink">
                  ترحيل الرصيد إلى {newYear}
                </span>
                <span className="mt-0.5 block text-[11.5px] leading-5 text-muted">
                  يصبح رصيد الافتتاح للسنة الجديدة {formatMoney(closingBalance)}.
                </span>
              </span>
              <span
                className={`mt-1 size-4 shrink-0 rounded-full border-2 ${
                  carry ? "border-forest bg-forest" : "border-ink/20 bg-white"
                }`}
                aria-hidden
              />
            </button>

            <button
              type="button"
              onClick={() => setCarry(false)}
              className={`flex w-full items-start gap-3 rounded-2xl border p-3.5 text-start transition ${
                !carry ? "border-forest/35 bg-sage-soft/45" : "border-ink/10 bg-white hover:border-forest/20"
              }`}
              aria-pressed={!carry}
            >
              <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-white text-[#846432]">
                <Wallet size={17} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-extrabold text-ink">تصفير الرصيد</span>
                <span className="mt-0.5 block text-[11.5px] leading-5 text-muted">
                  تبدأ السنة الجديدة برصيد افتتاحي صفر، مع توضيح مصير المبلغ.
                </span>
              </span>
              <span
                className={`mt-1 size-4 shrink-0 rounded-full border-2 ${
                  !carry ? "border-forest bg-forest" : "border-ink/20 bg-white"
                }`}
                aria-hidden
              />
            </button>
          </section>

          {noteRequired || note ? (
            <Field
              label={noteRequired ? "توضيح التصرف في الرصيد" : "ملاحظة الإغلاق (اختياري)"}
              required={noteRequired}
              hint="حتى 500 حرف"
            >
              <Textarea
                value={note}
                maxLength={500}
                placeholder="مثال: تم تسليم المبلغ المتبقي للجمعية…"
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>
          ) : null}

          {error ? (
            <p className="rounded-2xl bg-danger-soft px-4 py-3 text-[12.5px] font-semibold leading-6 text-[#a53d3d]" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}

      {step === "pin" ? (
        <div className="space-y-5">
          <div className="rounded-2xl bg-sage-soft/55 px-4 py-3.5">
            <p className="flex items-center gap-1.5 text-[11px] font-bold text-muted">
              <ShieldCheck size={15} aria-hidden />
              تأكيد نهائي
            </p>
            <div className="mt-2 space-y-1 text-[12.5px] text-ink">
              <p className="flex justify-between gap-2">
                <span className="text-muted">السنة التي ستُغلق</span>
                <span className="font-extrabold">{closedYear}</span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted">الرصيد الختامي</span>
                <span className="amount font-extrabold">{formatMoney(closingBalance)}</span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted">القرار</span>
                <span className="font-extrabold">
                  {carry ? `ترحيل إلى ${newYear}` : "تصفير الرصيد"}
                </span>
              </p>
            </div>
          </div>

          <div className="space-y-2 text-center">
            <span className="mx-auto grid size-11 place-items-center rounded-2xl bg-gold-soft text-[#846432]">
              <Lock size={20} aria-hidden />
            </span>
            <p className="text-[13px] font-bold text-ink">أدخلي رمزك السري لتأكيد الإغلاق</p>
            <p className="text-[11.5px] leading-5 text-muted">
              هذه الخطوة تحمي الصندوق من الإغلاق بالخطأ أو من حساب غير مخوّل.
            </p>
          </div>

          <PinInput value={pin} onChange={setPin} autoFocus disabled={busy} invalid={Boolean(error)} />

          <p className="text-center text-[11px] text-muted">
            بعد التأكيد لا يمكن استرجاع بيانات السنة إلا من النسخة الاحتياطية.
          </p>

          {error ? (
            <p className="rounded-2xl bg-danger-soft px-4 py-3 text-center text-[12.5px] font-semibold leading-6 text-[#a53d3d]" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}

      {step === "done" && result ? (
        <div className="space-y-5 text-center">
          <span className="mx-auto grid size-16 place-items-center rounded-full bg-[#e3f1e8] text-[#2f6f4b]">
            <CheckCircle2 size={32} aria-hidden />
          </span>
          <div>
            <h3 className="text-[17px] font-extrabold text-ink">أُغلقت سنة {result.closed_year} بنجاح</h3>
            <p className="mt-1 text-[12.5px] leading-6 text-muted">
              السنة المالية النشطة الآن <span className="font-bold text-ink">{result.new_year}</span>.
            </p>
          </div>
          <div className="mx-auto max-w-sm space-y-2 rounded-2xl bg-canvas p-4 text-[12.5px]">
            <p className="flex justify-between gap-2">
              <span className="text-muted">إجمالي المساهمات</span>
              <span className="amount font-bold text-ink">
                {formatMoney(result.total_contributions_minor)}
              </span>
            </p>
            <p className="flex justify-between gap-2">
              <span className="text-muted">إجمالي المصروفات</span>
              <span className="amount font-bold text-ink">
                {formatMoney(result.total_expenses_minor)}
              </span>
            </p>
            <p className="flex justify-between gap-2">
              <span className="text-muted">الرصيد المرحّل</span>
              <span className="amount font-bold text-forest">
                {formatMoney(result.carried_balance_minor)}
              </span>
            </p>
            {(result.advance_contributions_minor ?? 0) > 0 ? (
              <p className="flex justify-between gap-2">
                <span className="text-muted">مساهمات مقدمة للسنة {result.new_year} (محفوظة)</span>
                <span className="amount font-bold text-ink">
                  {formatMoney(result.advance_contributions_minor ?? 0)}
                </span>
              </p>
            ) : null}
          </div>
          <p className="text-[11px] leading-5 text-muted">
            احتفظي بملف النسخة الاحتياطية في مكان آمن. تم الاحتفاظ بسجل واحد لعملية الإغلاق.
          </p>
        </div>
      ) : null}
    </Sheet>
  );
}
