import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { useAuth } from "@/contexts/AuthContext";
import { useApp } from "@/contexts/AppContext";
import { useToast } from "@/contexts/ToastContext";
import { useQuery } from "@/hooks/useQuery";
import {
  buildAnnualBackup,
  getDashboard,
  updateCommunityName,
  type AnnualBackup,
} from "@/services/api";
import { downloadJson } from "@/lib/download";
import { errorMessage } from "@/lib/errors";
import { formatDateTime, formatMoney } from "@/lib/format";
import { AnnualCloseSheet } from "@/components/sheets/AnnualCloseSheet";
import {
  ArrowLeftRight,
  CalendarClock,
  Download,
  Pencil,
  Save,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "@/components/ui/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingBlock } from "@/components/ui/Spinner";
import { ForbiddenPage } from "./ForbiddenPage";

export function SettingsPage() {
  const { profile } = useAuth();
  const { settings, settingsLoading, refreshSettings, year } = useApp();
  const toast = useToast();

  const [name, setName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [closeOpen, setCloseOpen] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backup, setBackup] = useState<AnnualBackup | null>(null);

  const dashboardQuery = useQuery(
    () => getDashboard(year, new Date().getMonth() + 1),
    `settings-dashboard:${year}`,
  );

  useEffect(() => {
    if (settings) setName(settings.community_name);
  }, [settings?.community_name]);

  if (profile?.role !== "owner") {
    return (
      <ForbiddenPage message="إعدادات الصندوق والإغلاق السنوي متاحان لمالكة الصندوق فقط للحفاظ على سلامة البيانات." />
    );
  }

  const saveName = async () => {
    setNameError(null);
    const clean = name.trim();
    if (clean.length < 2 || clean.length > 60) {
      setNameError("اسم الصندوق يجب أن يكون بين حرفين و60 حرفاً.");
      return;
    }
    setSavingName(true);
    try {
      await updateCommunityName(clean);
      await refreshSettings();
      toast.success("تم تحديث اسم الصندوق.");
    } catch (error) {
      setNameError(errorMessage(error));
    } finally {
      setSavingName(false);
    }
  };

  const downloadBackup = async () => {
    if (!settings || !dashboardQuery.data) return;
    setBackupBusy(true);
    try {
      const file = await buildAnnualBackup(settings, dashboardQuery.data);
      downloadJson(`sandouq-backup-${settings.active_financial_year}.json`, file);
      setBackup(file);
      toast.success("تم تنزيل نسخة احتياطية كاملة.");
    } catch (error) {
      toast.error(errorMessage(error, "تعذر إنشاء النسخة الاحتياطية."));
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="إعدادات الصندوق"
        subtitle="اسم الصندوق، النسخ الاحتياطي، والإغلاق السنوي."
      />

      {settingsLoading && !settings ? (
        <LoadingBlock rows={3} />
      ) : !settings ? (
        <ErrorState message="تعذر تحميل إعدادات الصندوق." onRetry={() => void refreshSettings()} />
      ) : (
        <>
          <section className="card-surface rounded-3xl p-5">
            <div className="flex items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-sage-soft text-forest">
                <Pencil size={19} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-[14px] font-extrabold text-ink">اسم الصندوق</h2>
                <p className="mt-0.5 text-[11.5px] leading-5 text-muted">
                  يظهر في الواجهة والتقارير. يمكن تغييره في أي وقت.
                </p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <Field label="الاسم المعروض" className="flex-1">
                    <Input
                      value={name}
                      maxLength={60}
                      onChange={(event) => setName(event.target.value)}
                      invalid={Boolean(nameError)}
                    />
                  </Field>
                  <Button
                    className="self-end"
                    onClick={() => void saveName()}
                    loading={savingName}
                    disabled={name.trim() === settings.community_name}
                  >
                    <Save size={16} aria-hidden />
                    حفظ
                  </Button>
                </div>
                {nameError ? (
                  <p className="mt-1.5 text-xs font-semibold text-danger" role="alert">
                    {nameError}
                  </p>
                ) : null}
              </div>
            </div>
          </section>

          <section className="card-surface rounded-3xl p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[14px] font-extrabold text-ink">الوضع المالي الحالي</h2>
                <p className="mt-0.5 text-[11.5px] text-muted">السنة المالية النشطة {settings.active_financial_year}</p>
              </div>
              <Badge tone="gold">{settings.active_financial_year}</Badge>
            </div>

            {dashboardQuery.error && !dashboardQuery.data ? (
              <ErrorState className="mt-3" message={dashboardQuery.error} onRetry={dashboardQuery.reload} />
            ) : !dashboardQuery.data ? (
              <div className="mt-3">
                <LoadingBlock rows={2} />
              </div>
            ) : (
              <div className="mt-3 space-y-2.5">
                <div className="flex items-center justify-between rounded-2xl bg-sage-soft/60 px-4 py-3">
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-muted">
                    <Wallet size={15} aria-hidden />
                    الرصيد المتاح
                  </span>
                  <span className="amount text-[18px] font-extrabold text-forest">
                    {formatMoney(dashboardQuery.data.available_balance_minor)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11.5px]">
                  <div className="rounded-xl bg-canvas px-3 py-2">
                    <p className="text-muted">رصيد افتتاحي</p>
                    <p className="amount mt-0.5 font-bold text-ink">
                      {formatMoney(dashboardQuery.data.opening_balance_minor)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-canvas px-3 py-2">
                    <p className="text-muted">مساهمات السنة</p>
                    <p className="amount mt-0.5 font-bold text-ink">
                      {formatMoney(dashboardQuery.data.total_contributions_minor)}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className="card-surface rounded-3xl p-5">
            <div className="flex items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gold-soft text-[#846432]">
                <Download size={19} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-[14px] font-extrabold text-ink">النسخة الاحتياطية</h2>
                <p className="mt-0.5 text-[11.5px] leading-5 text-muted">
                  نزّلي نسخة JSON كاملة تشمل المشتركات والمساهمات والمصروفات للأرشفة أو الاستعادة
                  اليدوية.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-2.5"
                  onClick={() => void downloadBackup()}
                  loading={backupBusy}
                  disabled={!dashboardQuery.data}
                >
                  <Download size={15} aria-hidden />
                  تنزيل النسخة الاحتياطية
                </Button>
                {backup ? (
                  <p className="mt-2 text-[10.5px] text-muted">
                    آخر نسخة: {formatDateTime(backup.generated_at)} — {backup.members.length} مشتركة،{" "}
                    {backup.contributions.length} مساهمة، {backup.expenses.length} مصروف.
                  </p>
                ) : null}
              </div>
            </div>
          </section>

          <section className="rounded-3xl border border-warning/30 bg-[#fbf3e6] p-5">
            <div className="flex items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white text-[#846432]">
                <CalendarClock size={20} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-[14px] font-extrabold text-[#5f4720]">إغلاق السنة المالية</h2>
                <p className="mt-0.5 text-[11.5px] leading-6 text-[#7a5d2b]">
                  إنشاء نسخة احتياطية، ثم أرشفة سنة {settings.active_financial_year} وبدء سنة{" "}
                  {settings.active_financial_year + 1}. تبقى المشتركات والمسؤولات والإعدادات محفوظة.
                </p>
                <ExampleTimeline year={settings.active_financial_year} />
                <Button
                  className="mt-3"
                  variant="gold"
                  onClick={() => setCloseOpen(true)}
                  disabled={!dashboardQuery.data || !settings}
                >
                  <ArrowLeftRight size={16} aria-hidden />
                  بدء إغلاق السنة
                </Button>
              </div>
            </div>
          </section>

          <section className="card-surface rounded-3xl p-5">
            <div className="flex items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-sage-soft text-forest">
                <ShieldCheck size={20} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-[14px] font-extrabold text-ink">ملاحظات أمنية</h2>
                <ul className="mt-1.5 space-y-1.5 text-[11.5px] leading-6 text-muted">
                  <li>• الإغلاق السنوي يتطلب إدخال رمزك السري ويُنفّذ في معاملة واحدة.</li>
                  <li>• لا يمكن التراجع عن الإغلاق من التطبيق؛ استخدمي النسخة الاحتياطية عند الحاجة.</li>
                  <li>• مسؤولات الحسابات لا يمكنهن الوصول إلى هذه الصفحة.</li>
                  <li>• شغّلي التطبيق دائماً عبر HTTPS.</li>
                </ul>
              </div>
            </div>
          </section>

          {dashboardQuery.data ? (
            <AnnualCloseSheet
              open={closeOpen}
              onClose={() => setCloseOpen(false)}
              settings={settings}
              dashboard={dashboardQuery.data}
              onClosed={() => {
                void refreshSettings();
                dashboardQuery.reload();
                setBackup(null);
              }}
            />
          ) : null}
        </>
      )}

      <Link
        to="/more"
        className="flex items-center justify-center gap-1.5 text-center text-[11px] font-bold text-muted transition hover:text-forest"
      >
        <ShieldCheck size={13} aria-hidden />
        العودة إلى صفحة المزيد
      </Link>
    </div>
  );
}

function ExampleTimeline({ year }: { year: number }) {
  return (
    <div className="mt-2 flex items-center gap-1.5 text-[10.5px] font-bold text-[#7a5d2b]">
      <span className="grid size-8 place-items-center rounded-lg bg-white">سنة {year}</span>
      <span className="h-px flex-1 bg-[#d9c6a3]" aria-hidden />
      <Download size={13} aria-hidden />
      <span className="h-px flex-1 bg-[#d9c6a3]" aria-hidden />
      <span className="grid size-8 place-items-center rounded-lg bg-white">{year + 1}</span>
    </div>
  );
}
