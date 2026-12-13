import { useMemo, useState } from "react";
import { Plus, ReceiptText, Wallet } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { MonthSelector } from "@/components/ui/MonthSelector";
import { SearchInput } from "@/components/ui/SearchInput";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingBlock } from "@/components/ui/Spinner";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ExpenseSheet } from "@/components/sheets/ExpenseSheet";
import { useApp } from "@/contexts/AppContext";
import { useToast } from "@/contexts/ToastContext";
import { useQuery } from "@/hooks/useQuery";
import { deleteExpense, getDashboard, listExpenses } from "@/services/api";
import { errorMessage } from "@/lib/errors";
import { formatDate, formatMoney, monthName } from "@/lib/format";
import type { ExpenseRecord } from "@/types";

export function ExpensesPage() {
  const { year, selectedMonth, setSelectedMonth } = useApp();
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExpenseRecord | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const listQuery = useQuery(
    () => listExpenses(year, selectedMonth),
    `expenses:${year}:${selectedMonth}`,
  );
  const dashboardQuery = useQuery(
    () => getDashboard(year, selectedMonth),
    `dashboard:${year}:${selectedMonth}`,
  );

  const records = listQuery.data ?? [];
  const dashboard = dashboardQuery.data;
  const available = dashboard?.available_balance_minor ?? 0;

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return records;
    return records.filter(
      (record) =>
        record.title.toLowerCase().includes(needle) ||
        (record.notes ?? "").toLowerCase().includes(needle),
    );
  }, [search, records]);

  const monthTotal = useMemo(
    () => records.reduce((sum, record) => sum + record.amount_minor, 0),
    [records],
  );

  const refresh = () => {
    listQuery.reload();
    dashboardQuery.reload();
  };

  const openAdd = () => {
    setEditing(null);
    setSheetOpen(true);
  };

  const openEdit = (record: ExpenseRecord) => {
    setEditing(record);
    setSheetOpen(true);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await deleteExpense(deleteTarget.id);
      toast.success("تم حذف المصروف.");
      setDeleteTarget(null);
      refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="المصروفات"
        subtitle={`مصروفات ${monthName(selectedMonth)} ${year}.`}
        action={
          <Button size="sm" onClick={openAdd} className="rounded-full">
            <Plus size={16} aria-hidden />
            تسجيل
          </Button>
        }
      />

      <MonthSelector year={year} month={selectedMonth} onChange={setSelectedMonth} />

      <section className="card-surface rounded-3xl p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold text-muted">مصروفات {monthName(selectedMonth)}</p>
            <p className="amount mt-1 text-[24px] font-extrabold leading-8 text-[#a53d3d]">
              − {formatMoney(monthTotal)}
            </p>
          </div>
          <span className="grid size-10 place-items-center rounded-2xl bg-danger-soft text-[#a53d3d]">
            <ReceiptText size={19} aria-hidden />
          </span>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-ink/7 pt-3">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-muted">
            <Wallet size={14} aria-hidden />
            الرصيد المتاح في الصندوق
          </span>
          <span className="amount text-[14px] font-extrabold text-forest">
            {formatMoney(available)}
          </span>
        </div>
      </section>

      <SearchInput
        value={search}
        onChange={setSearch}
        placeholder="بحث في المصروفات…"
        label="بحث في المصروفات"
      />

      {listQuery.error && !listQuery.data ? (
        <ErrorState message={listQuery.error} onRetry={listQuery.reload} />
      ) : listQuery.loading && !listQuery.data ? (
        <LoadingBlock rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={search ? "لا توجد نتائج مطابقة" : `لا توجد مصروفات في ${monthName(selectedMonth)}`}
          description={
            search ? "جرّبي كلمة أخرى من عنوان المصروف." : "سجّلي أول مصروف لهذا الشهر من زر «تسجيل»."
          }
          icon={<ReceiptText size={23} />}
          action={
            <Button size="sm" onClick={openAdd}>
              <Plus size={16} aria-hidden />
              تسجيل مصروف
            </Button>
          }
        />
      ) : (
        <ul className="space-y-2">
          {filtered.map((record) => (
            <li key={record.id}>
              <button
                type="button"
                onClick={() => openEdit(record)}
                className="card-surface flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-start transition hover:border-forest/20 active:scale-[0.995]"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-danger-soft text-[#a53d3d]" aria-hidden>
                  <ReceiptText size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-extrabold text-ink">
                    {record.title}
                  </span>
                  <span className="mt-0.5 block truncate text-[10.5px] text-muted">
                    {formatDate(record.expense_date)} • {record.creator?.full_name ?? "—"}
                    {record.notes ? ` • ${record.notes}` : ""}
                  </span>
                </span>
                <span className="amount shrink-0 text-[13.5px] font-extrabold text-[#a53d3d]">
                  − {formatMoney(record.amount_minor)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <ExpenseSheet
        open={sheetOpen}
        onClose={() => {
          setSheetOpen(false);
          setEditing(null);
        }}
        onSaved={refresh}
        year={year}
        availableMinor={available}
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
        title="حذف المصروف"
        confirmLabel="حذف نهائي"
        description={
          deleteTarget ? (
            <p>
              سيتم حذف مصروف <span className="font-bold text-ink">{deleteTarget.title}</span> بمبلغ{" "}
              <span className="font-bold text-ink">{formatMoney(deleteTarget.amount_minor)}</span>. لا
              يمكن التراجع عن الحذف.
            </p>
          ) : null
        }
      />
    </div>
  );
}
