import { useMemo, useState } from "react";
import { ChevronLeft, Plus, UserRoundPlus, Users, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { MonthSelector } from "@/components/ui/MonthSelector";
import { SearchInput } from "@/components/ui/SearchInput";
import { Segmented } from "@/components/ui/Segmented";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingBlock } from "@/components/ui/Spinner";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { MemberDetailsSheet } from "@/components/sheets/MemberDetailsSheet";
import { MemberFormSheet } from "@/components/sheets/MemberFormSheet";
import { ContributionSheet } from "@/components/sheets/ContributionSheet";
import { useAuth } from "@/contexts/AuthContext";
import { useApp } from "@/contexts/AppContext";
import { useToast } from "@/contexts/ToastContext";
import { useQuery } from "@/hooks/useQuery";
import { getMembersOverview, updateMember, deleteMember } from "@/services/api";
import { errorMessage } from "@/lib/errors";
import { formatDate, formatMoney, monthName } from "@/lib/format";
import { matchesMemberSearch } from "@/lib/search";
import type { ContributionRecord, MemberOverview } from "@/types";

type Filter = "all" | "paid" | "unpaid" | "archived";

export function MembersPage() {
  const { year, selectedMonth, setSelectedMonth } = useApp();
  const { profile } = useAuth();
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [details, setDetails] = useState<MemberOverview | null>(null);
  const [editing, setEditing] = useState<MemberOverview | null>(null);
  const [adding, setAdding] = useState(false);
  const [contributionFor, setContributionFor] = useState<MemberOverview | null>(null);
  const [editingContribution, setEditingContribution] = useState<ContributionRecord | null>(null);
  const [toggleTarget, setToggleTarget] = useState<MemberOverview | null>(null);
  const [toggleBusy, setToggleBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MemberOverview | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [viewNextYear, setViewNextYear] = useState(false);
  const viewYear = year + (viewNextYear ? 1 : 0);

  const query = useQuery(
    () => getMembersOverview(viewYear, selectedMonth),
    `members:${viewYear}:${selectedMonth}`,
  );

  const members = query.data ?? [];

  const counts = useMemo(
    () => ({
      all: members.length,
      paid: members.filter((member) => member.paid_minor > 0).length,
      unpaid: members.filter((member) => member.is_eligible && member.paid_minor === 0).length,
      archived: members.filter((member) => !member.is_active).length,
    }),
    [members],
  );

  const filtered = useMemo(() => {
    return members.filter((member) => {
      if (filter === "paid" && member.paid_minor <= 0) return false;
      if (filter === "unpaid" && !(member.is_eligible && member.paid_minor === 0)) return false;
      if (filter === "archived" && member.is_active) return false;
      if (!search.trim()) return true;
      return matchesMemberSearch(search, member.full_name, member.phone);
    });
  }, [filter, members, search]);

  const refreshAll = () => {
    query.reload();
  };

  const toggleActive = async () => {
    if (!toggleTarget) return;
    setToggleBusy(true);
    try {
      await updateMember(toggleTarget.id, { is_active: !toggleTarget.is_active });
      toast.success(
        toggleTarget.is_active ? "تمت أرشفة المشتركة مع الحفاظ على سجلها." : "تمت استعادة المشتركة.",
      );
      setToggleTarget(null);
      query.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setToggleBusy(false);
    }
  };

  const deleteMemberHandler = async () => {
    if (!deleteTarget || deleteTarget.id === (profile?.id ?? "")) {
      toast.error("لا يمكن حذف المالك من القائمة.");
      setDeleteTarget(null);
      return;
    }
    setDeleteBusy(true);
    try {
      await deleteMember(deleteTarget.id);
      toast.success(`تم حذف ${deleteTarget.full_name} من المشتركات.`);
      setDeleteTarget(null);
      query.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="المشتركات"
        subtitle={`${counts.all} مشتركة مسجّلة في الصندوق.`}
        action={
          <Button size="sm" onClick={() => setAdding(true)} className="rounded-full">
            <Plus size={16} aria-hidden />
            إضافة
          </Button>
        }
      />

      <Segmented
        label="اختيار سنة العرض"
        value={viewNextYear ? "next" : "current"}
        onChange={(value) => setViewNextYear(value === "next")}
        options={[
          { value: "current", label: `${year} الحالية` },
          { value: "next", label: `${year + 1} مقدمًا` },
        ]}
      />

      <MonthSelector year={viewYear} month={selectedMonth} onChange={setSelectedMonth} />

      <SearchInput
        value={search}
        onChange={setSearch}
        placeholder="بحث بالاسم أو رقم الهاتف…"
        label="بحث في المشتركات"
      />

      <Segmented
        label="تصفية المشتركات"
        value={filter}
        onChange={(value) => setFilter(value)}
        options={[
          { value: "all", label: "الكل", count: counts.all },
          { value: "paid", label: "مساهِمات", count: counts.paid },
          { value: "unpaid", label: "غير مسددات", count: counts.unpaid },
          { value: "archived", label: "مؤرشفات", count: counts.archived },
        ]}
      />

      {query.error && !query.data ? (
        <ErrorState message={query.error} onRetry={query.reload} />
      ) : query.loading && !query.data ? (
        <LoadingBlock rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={
            search
              ? "لا توجد نتائج مطابقة"
              : filter === "unpaid"
                ? `لا توجد غير مسددات في ${monthName(selectedMonth)}`
                : filter === "archived"
                  ? "لا توجد مشتركات مؤرشفات"
                  : "لا توجد مشتركات بعد"
          }
          description={
            search
              ? "جرّبي اسماً آخر أو جزءاً من رقم الهاتف."
              : "أضيفي مشتركة جديدة لتبدأ متابعة مساهماتها."
          }
          icon={<Users size={23} />}
          action={
            <Button size="sm" onClick={() => setAdding(true)}>
              <UserRoundPlus size={16} aria-hidden />
              إضافة مشتركة
            </Button>
          }
        />
      ) : (
        <ul className="space-y-1.5">
          {filtered.map((member) => (
            <li key={member.id} className="w-full">
              <div className="card-surface flex w-full items-center gap-2 rounded-2xl px-3.5 py-3">
                <button
                  type="button"
                  onClick={() => setDetails(member)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-start transition active:scale-[0.995]"
                >
                  <Avatar name={member.full_name} muted={!member.is_active} />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-[13.5px] font-extrabold text-ink">
                        {member.full_name}
                      </span>
                      {!member.is_active ? (
                        <Badge tone="muted" className="shrink-0">
                          مؤرشفة
                        </Badge>
                      ) : null}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-muted">
                      <span>انضمت {formatDate(member.joined_at)}</span>
                      {member.payment_count > 1 ? (
                        <>
                          <span aria-hidden>•</span>
                          <span>{member.payment_count} دفعات</span>
                        </>
                      ) : null}
                    </span>
                  </span>
                  <span className="shrink-0 text-end">
                    {member.paid_minor > 0 ? (
                      <>
                        <span className="amount block text-[13px] font-extrabold text-[#2f6f4b]">
                          {formatMoney(member.paid_minor, { currency: false })}
                        </span>
                        <span className="mt-0.5 block text-[10px] font-semibold text-muted">
                          مساهمة {monthName(selectedMonth)}
                        </span>
                      </>
                    ) : member.is_eligible ? (
                      <>
                        <span className="amount block text-[13px] font-extrabold text-[#a53d3d]">—</span>
                        <span className="mt-0.5 block text-[10px] font-semibold text-[#a53d3d]/80">
                          غير مسددة
                        </span>
                      </>
                    ) : (
                      <span className="block text-[10px] font-semibold text-muted">غير مؤهلة</span>
                    )}
                  </span>
                  <ChevronLeft size={16} className="shrink-0 text-muted/60" aria-hidden />
                </button>
                {member.is_active && member.id !== (profile?.id ?? "") ? (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(member)}
                    className="flex size-7 shrink-0 items-center justify-center rounded-md bg-red-100/20 text-red-600 transition-colors hover:bg-red-200/30"
                    title="حذف المشتركة"
                    aria-label={`حذف ${member.full_name}`}
                  >
                    <Trash2 size={14} aria-hidden />
                  </button>
                ) : (
                  <span aria-hidden className="size-7 shrink-0" />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <MemberDetailsSheet
        open={Boolean(details)}
        member={details}
        year={viewYear}
        month={selectedMonth}
        onClose={() => setDetails(null)}
        onEdit={(member) => {
          setDetails(null);
          setEditing(member);
        }}
        onAddContribution={(member) => {
          setDetails(null);
          setContributionFor(member);
        }}
        onEditContribution={(record) => {
          setDetails(null);
          setEditingContribution(record);
        }}
        onToggleActive={(member) => {
          setDetails(null);
          setToggleTarget(member);
        }}
      />

      <MemberFormSheet
        open={adding || Boolean(editing)}
        member={editing}
        onClose={() => {
          setAdding(false);
          setEditing(null);
        }}
        onSaved={refreshAll}
        existingMembers={members}
      />

      <ContributionSheet
        open={Boolean(contributionFor) || Boolean(editingContribution)}
        onClose={() => {
          setContributionFor(null);
          setEditingContribution(null);
        }}
        onSaved={refreshAll}
        year={year}
        month={selectedMonth}
        members={members.map((member) => ({
          id: member.id,
          full_name: member.full_name,
          phone: member.phone,
          joined_at: member.joined_at,
          is_active: member.is_active,
        }))}
        presetMember={
          contributionFor
            ? {
                id: contributionFor.id,
                full_name: contributionFor.full_name,
                phone: contributionFor.phone,
                joined_at: contributionFor.joined_at,
                is_active: contributionFor.is_active,
              }
            : null
        }
        record={editingContribution}
        confirmAmountChange={Boolean(editingContribution)}
      />

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={toggleActive}
        loading={toggleBusy}
        title={toggleTarget?.is_active ? "أرشفة المشتركة" : "استعادة المشتركة"}
        confirmLabel={toggleTarget?.is_active ? "أرشفة" : "استعادة"}
        danger={Boolean(toggleTarget?.is_active)}
        description={
          toggleTarget?.is_active ? (
            <p>
              ستُخفى <span className="font-bold text-ink">{toggleTarget.full_name}</span> من قائمة
              النشطات، لكن سجل مساهماتها يبقى محفوظاً ويمكن استعادتها في أي وقت.
            </p>
          ) : (
            <p>
              ستعود <span className="font-bold text-ink">{toggleTarget?.full_name}</span> إلى قائمة
              المشتركات النشطات.
            </p>
          )
        }
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={deleteMemberHandler}
        loading={deleteBusy}
        title="حذف المشتركة"
        confirmLabel="حذف"
        danger={true}
        description={
          <p>
            ستُحذف <span className="font-bold text-ink">{deleteTarget?.full_name}</span>
            من قائمة المشتركات، ويبقى سجل مساهماتها محفوظاً في التقارير
            والمصاريف. هذه الإجراء不可撤销 من قائمة المشتركات النشطات.
          </p>
        }
      />
    </div>
  );
}
