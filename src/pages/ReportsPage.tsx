import { useMemo, useState } from "react";
import { Copy, Download, FileBarChart, MessageCircle, Printer } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { MonthSelector } from "@/components/ui/MonthSelector";
import { Segmented } from "@/components/ui/Segmented";
import { Button } from "@/components/ui/Button";
import { BrandMark } from "@/components/ui/BrandMark";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingBlock } from "@/components/ui/Spinner";
import { useApp } from "@/contexts/AppContext";
import { useToast } from "@/contexts/ToastContext";
import { useQuery } from "@/hooks/useQuery";
import { getDashboard } from "@/services/api";
import { buildReportCsv, buildReportText, reportFilename, type ReportKind } from "@/lib/report";
import { copyToClipboard, downloadCsv } from "@/lib/download";
import { formatDateTime, formatMoney, monthName } from "@/lib/format";

export function ReportsPage() {
  const { year, selectedMonth, setSelectedMonth, settings, settingsLoading } = useApp();
  const toast = useToast();
  const [kind, setKind] = useState<ReportKind>("monthly");

  const query = useQuery(() => getDashboard(year, selectedMonth), `dashboard:${year}:${selectedMonth}`);
  const data = query.data;

  const reportText = useMemo(
    () => (settings && data ? buildReportText({ settings, dashboard: data, kind }) : ""),
    [settings, data, kind],
  );

  const copy = async () => {
    if (!reportText) return;
    const ok = await copyToClipboard(reportText);
    if (ok) toast.success("تم نسخ التقرير. يمكنك لصقه في أي تطبيق.");
    else toast.error("تعذر نسخ التقرير. جرّبي الطباعة أو التنزيل.");
  };

  const shareWhatsApp = () => {
    if (!reportText) return;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(reportText)}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  const downloadReport = () => {
    if (!settings || !data) return;
    downloadCsv(reportFilename(settings, data, kind), buildReportCsv({ settings, dashboard: data, kind }));
    toast.success("تم تنزيل التقرير بصيغة CSV.");
  };

  const print = () => window.print();

  const loading = (settingsLoading && !settings) || (query.loading && !data);

  return (
    <div className="space-y-4">
      <PageHeader
        title="التقارير"
        subtitle="تقارير إجمالية جاهزة للنسخ والمشاركة والطباعة."
        action={
          <span className="grid size-11 place-items-center rounded-2xl bg-white text-forest shadow-soft">
            <FileBarChart size={20} aria-hidden />
          </span>
        }
      />

      <MonthSelector year={year} month={selectedMonth} onChange={setSelectedMonth} />

      <Segmented
        label="نوع التقرير"
        value={kind}
        onChange={setKind}
        options={[
          { value: "monthly", label: `تقرير ${monthName(selectedMonth)}` },
          { value: "annual", label: `تقرير السنة ${year}` },
        ]}
      />

      {query.error && !data ? (
        <ErrorState message={query.error} onRetry={query.reload} />
      ) : loading || !settings || !data ? (
        <LoadingBlock rows={4} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <Button variant="secondary" size="sm" onClick={() => void copy()}>
              <Copy size={15} aria-hidden />
              نسخ التقرير
            </Button>
            <Button variant="secondary" size="sm" onClick={shareWhatsApp}>
              <MessageCircle size={15} aria-hidden />
              واتساب
            </Button>
            <Button variant="secondary" size="sm" onClick={downloadReport}>
              <Download size={15} aria-hidden />
              تنزيل CSV
            </Button>
            <Button variant="secondary" size="sm" onClick={print}>
              <Printer size={15} aria-hidden />
              طباعة
            </Button>
          </div>

          <article className="print-area card-surface rounded-3xl p-5 sm:p-6">
            <header className="flex items-start justify-between gap-3 border-b border-ink/10 pb-4">
              <div>
                <BrandMark size="sm" showText={false} />
                <h2 className="mt-2 text-[17px] font-extrabold text-ink">{settings.community_name}</h2>
                <p className="mt-0.5 text-[12px] text-muted">
                  {kind === "monthly"
                    ? `تقرير ${monthName(data.month)} ${year}`
                    : `التقرير السنوي — السنة المالية ${year}`}
                </p>
              </div>
              <div className="text-end text-[10.5px] leading-5 text-muted">
                <p>Caisse Sammouga</p>
                <p>{formatDateTime(new Date().toISOString())}</p>
              </div>
            </header>

            <section className="mt-4 grid grid-cols-2 gap-2.5">
              <ReportCell label="الرصيد الافتتاحي" value={formatMoney(data.opening_balance_minor)} />
              <ReportCell label="الرصيد المتاح" value={formatMoney(data.available_balance_minor)} strong />
              <ReportCell label="إجمالي المساهمات" value={formatMoney(data.total_contributions_minor)} />
              <ReportCell label="إجمالي المصروفات" value={formatMoney(data.total_expenses_minor)} />
            </section>

            {kind === "monthly" ? (
              <section className="mt-4 rounded-2xl bg-canvas p-4">
                <h3 className="text-[12.5px] font-extrabold text-ink">
                  حركة {monthName(data.month)} {year}
                </h3>
                <dl className="mt-2 space-y-1.5 text-[12px]">
                  <Row label="مساهمات الشهر" value={formatMoney(data.monthly.contributions_minor)} />
                  <Row
                    label={`مصروفات الشهر (${data.monthly.expense_count} مصروف)`}
                    value={formatMoney(data.monthly.expenses_minor)}
                  />
                  <Row label="المشتركات المؤهلات" value={String(data.monthly.eligible_count)} />
                  <Row label="المساهمات المسددة" value={String(data.monthly.paid_count)} />
                  <Row label="غير المسددات" value={String(data.monthly.unpaid_count)} />
                  <Row label="نسبة المشاركة" value={`${data.monthly.participation_percent}%`} />
                </dl>
              </section>
            ) : (
              <section className="mt-4 rounded-2xl bg-canvas p-4">
                <h3 className="text-[12.5px] font-extrabold text-ink">ملخص السنة المالية {year}</h3>
                <dl className="mt-2 space-y-1.5 text-[12px]">
                  <Row label="المشتركات النشطات" value={String(data.active_members_count)} />
                  <Row label="مصروفات الشهر المحدد" value={formatMoney(data.monthly.expenses_minor)} />
                  <Row label="مساهمات الشهر المحدد" value={formatMoney(data.monthly.contributions_minor)} />
                </dl>
              </section>
            )}

            <footer className="mt-4 border-t border-ink/10 pt-3">
              <p className="text-[10.5px] leading-5 text-muted">
                هذا تقرير إجمالي لا يتضمن أسماء المشتركات أو أرقام هواتفهن. تُدار البيانات مالياً
                ضمن صندوق مشترك واحد، والرصيد = الرصيد الافتتاحي + المساهمات − المصروفات.
              </p>
            </footer>
          </article>

          <p className="flex items-center justify-center gap-1.5 text-center text-[10.5px] text-muted">
            <FileBarChart size={13} aria-hidden />
            يمكنك مشاركة التقرير النصي عبر واتساب أو نسخه، دون كشف بيانات شخصية.
          </p>
        </>
      )}
    </div>
  );
}

function ReportCell({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`rounded-2xl border px-3.5 py-3 ${strong ? "border-forest/20 bg-sage-soft/50" : "border-ink/8"}`}>
      <p className="text-[10px] font-bold text-muted">{label}</p>
      <p className={`amount mt-1 text-[13.5px] font-extrabold ${strong ? "text-forest" : "text-ink"}`}>
        {value}
      </p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="text-muted">{label}</dt>
      <dd className="amount font-bold text-ink">{value}</dd>
    </div>
  );
}
