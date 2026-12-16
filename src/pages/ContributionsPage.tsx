import { useMemo, useState } from "react";
import { CheckCircle2, Coins, Download, FileDown, Plus, Share2, Users } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { MonthSelector } from "@/components/ui/MonthSelector";
import { SearchInput } from "@/components/ui/SearchInput";
import { Segmented } from "@/components/ui/Segmented";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingBlock } from "@/components/ui/Spinner";
import { TransactionRow } from "@/components/ui/TransactionRow";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ContributionSheet } from "@/components/sheets/ContributionSheet";
import { useApp } from "@/contexts/AppContext";
import { useToast } from "@/contexts/ToastContext";
import { useQuery } from "@/hooks/useQuery";
import {
  deleteContribution,
  getAnnualFinancialData,
  getDashboard,
  getMembersOverview,
  listContributions,
} from "@/services/api";
import { buildAnnualFinancialSummary } from "@/lib/annualReport";
import { buildAnnualFinancialPdf } from "@/lib/annualFinancialPdf";
import { errorMessage } from "@/lib/errors";
import { formatDate, formatMoney, monthName } from "@/lib/format";
import { matchesMemberSearch, normalizeSearchText } from "@/lib/search";
import { downloadBlob } from "@/lib/download";
import {
  buildContributorsPdf,
  shareContributorsPdf,
  supportsPdfShare,
} from "@/lib/contributorsPdf";
import type { ContributionRecord, MemberBasic, MemberOverview } from "@/types";

type Filter = "paid" | "unpaid";

export function ContributionsPage() {
  const { year, selectedMonth, setSelectedMonth, settings } = useApp();
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("paid");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<ContributionRecord | null>(null);
  const [preset, setPreset] = useState<MemberBasic | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ContributionRecord | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [pdfAction, setPdfAction] = useState<
    "download" | "share" | "annual-download" | "annual-share" | null
  >(null);
  const [canSharePdf] = useState(() => supportsPdfShare());
  const [viewNextYear, setViewNextYear] = useState(false);
  const viewYear = year + (viewNextYear ? 1 : 0);

  const listQuery = useQuery(
    () => listContributions(viewYear, selectedMonth),
    `contributions:${viewYear}:${selectedMonth}`,
  );
  const dashboardQuery = useQuery(
    () => getDashboard(viewYear, selectedMonth),
    `dashboard:${viewYear}:${selectedMonth}`,
  );
  const membersQuery = useQuery(
    () => getMembersOverview(viewYear, selectedMonth),
    `members:${viewYear}:${selectedMonth}`,
  );

  const records = listQuery.data ?? [];
  const overview = membersQuery.data ?? [];
  const dashboard = dashboardQuery.data;

  const memberBasics: MemberBasic[] = useMemo(
    () =>
      overview.map((member) => ({
        id: member.id,
        full_name: member.full_name,
        phone: member.phone,
        joined_at: member.joined_at,
        is_active: member.is_active,
      })),
    [overview],
  );

  const unpaid = useMemo(
    () => overview.filter((member) => member.is_eligible && member.payment_count === 0),
    [overview],
  );

  const needle = normalizeSearchText(search);
  const paidFiltered = useMemo(() => {
    if (!needle) return records;
    return records.filter(
      (record) =>
        matchesMemberSearch(search, record.member?.full_name ?? "", null) ||
        normalizeSearchText(record.notes ?? "").includes(needle),
    );
  }, [needle, records, search]);

  const unpaidFiltered = useMemo(() => {
    if (!needle) return unpaid;
    return unpaid.filter((member) => matchesMemberSearch(search, member.full_name, member.phone));
  }, [needle, unpaid, search]);

  const monthTotal = useMemo(
    () => records.reduce((sum, record) => sum + record.amount_minor, 0),
    [records],
  );

  const contributorsCount = useMemo(
    () => new Set(records.map((record) => record.member_id)).size,
    [records],
  );

  const refresh = () => {
    listQuery.reload();
    dashboardQuery.reload();
    membersQuery.reload();
  };

  const openAdd = (member?: MemberOverview) => {
    setEditing(null);
    setPreset(
      member
        ? {
            id: member.id,
            full_name: member.full_name,
            phone: member.phone,
            joined_at: member.joined_at,
            is_active: member.is_active,
          }
        : null,
    );
    setSheetOpen(true);
  };

  const openEdit = (record: ContributionRecord) => {
    setPreset(null);
    setEditing(record);
    setSheetOpen(true);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await deleteContribution(deleteTarget.id);
      toast.success("تم حذف المساهمة.");
      setDeleteTarget(null);
      refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDeleteBusy(false);
    }
  };

  const exportContributorsPdf = async (mode: "download" | "share") => {
    if (!settings || records.length === 0) return;
    setPdfAction(mode);
    try {
      const file = await buildContributorsPdf({
        settings,
        year: viewYear,
        month: selectedMonth,
        records,
      });

      if (mode === "share") {
        try {
          const shared = await shareContributorsPdf(
            file.blob,
            file.filename,
            `كشف مساهمات ${monthName(selectedMonth)} ${viewYear}`,
          );
          if (shared) {
            toast.success("تم فتح خيارات مشاركة كشف PDF.");
            return;
          }
        } catch (error) {
          if ((error as { name?: string }).name === "AbortError") return;
        }
      }

      downloadBlob(file.filename, file.blob);
      toast.success("تم تنزيل كشف المساهمات بصيغة PDF.");
    } catch (error) {
      toast.error(errorMessage(error, "تعذر إنشاء كشف PDF."));
    } finally {
      setPdfAction(null);
    }
  };

  const exportAnnualFinancialPdf = async (mode: "annual-download" | "annual-share") => {
    setPdfAction(mode);
    try {
      // Fresh full-year data, independent of the selected monthly filter.
      const data = await getAnnualFinancialData(year);
      const summary = buildAnnualFinancialSummary({
        members: data.members,
        contributions: data.contributions,
        advanceContributions: data.advanceContributions,
        expenses: data.expenses,
        openingBalanceMinor: data.settings.opening_balance_minor,
      });
      const file = await buildAnnualFinancialPdf({
        communityName: data.settings.community_name,
        currency: data.settings.currency,
        year,
        generatedAt: new Date(),
        summary,
      });

      if (mode === "annual-share") {
        try {
          const shared = await shareContributorsPdf(
            file.blob,
            file.filename,
            `التقرير المالي الشامل ${year}`,
          );
          if (shared) {
            toast.success("تم فتح خيارات مشاركة التقرير المالي PDF.");
            return;
          }
        } catch (error) {
          if ((error as { name?: string }).name === "AbortError") return;
        }
      }

      downloadBlob(file.filename, file.blob);
      toast.success("تم تنزيل التقرير المالي الشامل بصيغة PDF.");
    } catch (error) {
      toast.error(errorMessage(error, "تعذر إنشاء التقرير المالي الشامل."));
    } finally {
      setPdfAction(null);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="المساهمات"
        subtitle={`متابعة مساهمات ${monthName(selectedMonth)} ${viewYear}.`}
        action={
          <Button size="sm" onClick={() => openAdd()} className="rounded-full">
            <Plus size={16} aria-hidden />
            تسجيل
          </Button>
        }
      />

      <Segmented
        label="اختيار سنة المساهمات"
        value={viewNextYear ? "next" : "current"}
        onChange={(value) => setViewNextYear(value === "next")}
        options={[
          { value: "current", label: `${year} الحالية` },
          { value: "next", label: `${year + 1} مقدمًا` },
        ]}
      />

      <MonthSelector year={viewYear} month={selectedMonth} onChange={setSelectedMonth} />

      <section className="card-surface rounded-3xl p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold text-muted">مساهمات {monthName(selectedMonth)}</p>
            <p className="amount mt-1 text-[24px] font-extrabold leading-8 text-forest">
              {formatMoney(dashboard?.monthly.contributions_minor ?? monthTotal)}
            </p>
          </div>
          <Badge tone={dashboard && dashboard.monthly.participation_percent >= 100 ? "success" : "gold"}>
            {dashboard?.monthly.participation_percent ?? 0}% مشاركة
          </Badge>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-ink/7 pt-3 text-center">
          <div>
            <p className="amount text-[14px] font-extrabold text-ink">
              {dashboard?.monthly.paid_count ?? paidFiltered.length}
            </p>
            <p className="text-[10px] font-semibold text-muted">مسددة</p>
          </div>
          <div>
            <p className="amount text-[14px] font-extrabold text-[#a53d3d]">
              {dashboard?.monthly.unpaid_count ?? unpaid.length}
            </p>
            <p className="text-[10px] font-semibold text-muted">غير مسددة</p>
          </div>
          <div>
            <p className="amount text-[14px] font-extrabold text-ink">{records.length}</p>
            <p className="text-[10px] font-semibold text-muted">عدد الدفعات</p>
          </div>
        </div>
      </section>

      <section className="card-surface rounded-3xl p-4">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gold-soft text-[#846432]">
            <FileDown size={19} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[13.5px] font-extrabold text-ink">
              كشف المشتركات المساهمات PDF
            </h2>
            <p className="mt-0.5 text-[11px] leading-5 text-muted">
              {records.length > 0
                ? `${contributorsCount} مشتركة • ${formatMoney(monthTotal)} • ${monthName(selectedMonth)} ${viewYear}`
                : `لا توجد مساهمات مسجلة في ${monthName(selectedMonth)} ${viewYear} لتصديرها.`}
            </p>
          </div>
        </div>

        <div className={`mt-3 grid gap-2 ${canSharePdf ? "grid-cols-2" : "grid-cols-1"}`}>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void exportContributorsPdf("download")}
            loading={pdfAction === "download"}
            disabled={records.length === 0 || pdfAction !== null}
          >
            <Download size={15} aria-hidden />
            تحميل PDF
          </Button>
          {canSharePdf ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => void exportContributorsPdf("share")}
              loading={pdfAction === "share"}
              disabled={records.length === 0 || pdfAction !== null}
            >
              <Share2 size={15} aria-hidden />
              مشاركة PDF
            </Button>
          ) : null}
        </div>

        <div className={`mt-2 grid gap-2 ${canSharePdf ? "grid-cols-2" : "grid-cols-1"}`}>
          <Button
            size="sm"
            variant="secondary"
            className="py-2 leading-5"
            onClick={() => void exportAnnualFinancialPdf("annual-download")}
            loading={pdfAction === "annual-download"}
            disabled={pdfAction !== null}
          >
            <Download size={15} aria-hidden />
            تحميل التقرير المالي الشامل
          </Button>
          {canSharePdf ? (
            <Button
              size="sm"
              variant="outline"
              className="py-2 leading-5"
              onClick={() => void exportAnnualFinancialPdf("annual-share")}
              loading={pdfAction === "annual-share"}
              disabled={pdfAction !== null}
            >
              <Share2 size={15} aria-hidden />
              مشاركة التقرير المالي الشامل
            </Button>
          ) : null}
        </div>

        <p className="mt-2 text-[10px] leading-5 text-muted">
          يتضمن الكشف أسماء المشتركات اللواتي دفعن خلال الشهر ومبالغهن الإجمالية فقط. أما التقرير المالي الشامل
          فيغطي السنة المالية كاملة من بدايتها إلى تاريخ إصداره.
        </p>
      </section>

      <SearchInput
        value={search}
        onChange={setSearch}
        placeholder="بحث باسم المشتركة أو ملاحظة…"
        label="بحث في المساهمات"
      />

      <Segmented
        label="تصفية المساهمات"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "paid", label: "المساهمات المسجلة", count: records.length },
          { value: "unpaid", label: "غير المسددات", count: unpaid.length },
        ]}
      />

      {filter === "paid" ? (
        listQuery.error && !listQuery.data ? (
          <ErrorState message={listQuery.error} onRetry={listQuery.reload} />
        ) : listQuery.loading && !listQuery.data ? (
          <LoadingBlock rows={5} />
        ) : paidFiltered.length === 0 ? (
          <EmptyState
            title={search ? "لا توجد نتائج مطابقة" : `لا توجد مساهمات في ${monthName(selectedMonth)}`}
            description={
              search
                ? "جرّبي اسماً آخر أو جزءاً من الملاحظة."
                : "سجّلي أول مساهمة لهذا الشهر من زر «تسجيل»."
            }
            icon={<Coins size={23} />}
            action={
              <Button size="sm" onClick={() => openAdd()}>
                <Plus size={16} aria-hidden />
                تسجيل مساهمة
              </Button>
            }
          />
        ) : (
          <section className="card-surface rounded-3xl p-2">
            <div className="divide-y divide-ink/6">
              {paidFiltered.map((record) => (
                <TransactionRow
                  key={record.id}
                  kind="contribution"
                  title={record.member?.full_name ?? "مشتركة"}
                  subtitle={`${formatDate(record.payment_date)} • ${record.creator?.full_name ?? "—"}${
                    record.notes ? ` • ${record.notes}` : ""
                  }`}
                  amountMinor={record.amount_minor}
                  trailing={`عن ${monthName(record.contribution_month)}`}
                  onClick={() => openEdit(record)}
                />
              ))}
            </div>
          </section>
        )
      ) : membersQuery.error && !membersQuery.data ? (
        <ErrorState message={membersQuery.error} onRetry={membersQuery.reload} />
      ) : membersQuery.loading && !membersQuery.data ? (
        <LoadingBlock rows={5} />
      ) : unpaidFiltered.length === 0 ? (
        <EmptyState
          title={`لا توجد غير مسددات في ${monthName(selectedMonth)}`}
          description="كل المشتركات المؤهلات سجّلن مساهماتهن لهذا الشهر."
          icon={<CheckCircle2 size={23} />}
        />
      ) : (
        <ul className="space-y-1.5">
          {unpaidFiltered.map((member) => (
            <li key={member.id}>
              <div className="card-surface flex items-center gap-3 rounded-2xl px-3.5 py-3">
                <Avatar name={member.full_name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-extrabold text-ink">{member.full_name}</p>
                  <p className="mt-0.5 text-[10.5px] text-muted">
                    مؤهلة منذ {formatDate(member.joined_at)}
                  </p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => openAdd(member)}>
                  <Plus size={14} aria-hidden />
                  تسجيل
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {filter === "unpaid" && unpaidFiltered.length > 0 ? (
        <p className="flex items-center justify-center gap-1.5 text-center text-[10.5px] text-muted">
          <Users size={13} aria-hidden />
          المشتركات المنضمات بعد نهاية الشهر لا تُحتسب عليهن مساهمات سابقة.
        </p>
      ) : null}

      <ContributionSheet
        open={sheetOpen}
        onClose={() => {
          setSheetOpen(false);
          setEditing(null);
          setPreset(null);
        }}
        onSaved={refresh}
        year={year}
        month={selectedMonth}
        members={memberBasics}
        membersLoading={membersQuery.loading}
        presetMember={preset}
        record={editing}
        onRequestDelete={(record) => {
          setSheetOpen(false);
          setEditing(null);
          setDeleteTarget(record);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleteBusy}
        danger
        title="حذف المساهمة"
        confirmLabel="حذف نهائي"
        description={
          deleteTarget ? (
            <p>
              سيتم حذف مساهمة <span className="font-bold text-ink">{deleteTarget.member?.full_name}</span>{" "}
              بمبلغ <span className="font-bold text-ink">{formatMoney(deleteTarget.amount_minor)}</span>{" "}
              عن {monthName(deleteTarget.contribution_month)}. لا يمكن التراجع عن الحذف.
            </p>
          ) : null
        }
      />
    </div>
  );
}
