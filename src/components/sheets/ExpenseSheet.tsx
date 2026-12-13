import { useEffect, useId, useState } from "react";
import { ReceiptText, Trash2, Wallet } from "lucide-react";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { useToast } from "@/contexts/ToastContext";
import { createExpense, updateExpense } from "@/services/api";
import { defaultPaymentDate, newRequestId } from "@/lib/ids";
import { errorMessage } from "@/lib/errors";
import { formatMoney, minorToInput, parseAmountToMinor, todayISO } from "@/lib/format";
import type { ExpenseRecord } from "@/types";

interface ExpenseSheetProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  year: number;
  availableMinor: number;
  record?: ExpenseRecord | null;
  onRequestDelete?: (record: ExpenseRecord) => void;
}

export function ExpenseSheet({
  open,
  onClose,
  onSaved,
  year,
  availableMinor,
  record,
  onRequestDelete,
}: ExpenseSheetProps) {
  const toast = useToast();
  const baseId = useId();
  const editing = Boolean(record);

  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [expenseDate, setExpenseDate] = useState(defaultPaymentDate(year));
  const [notes, setNotes] = useState("");
  const [requestId, setRequestId] = useState(newRequestId());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);
    setRequestId(newRequestId());
    if (record) {
      setTitle(record.title);
      setAmount(minorToInput(record.amount_minor));
      setExpenseDate(record.expense_date);
      setNotes(record.notes ?? "");
      return;
    }
    setTitle("");
    setAmount("");
    setExpenseDate(defaultPaymentDate(year));
    setNotes("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record?.id]);

  const amountMinor = parseAmountToMinor(amount);
  const availableAfter =
    availableMinor + (record?.amount_minor ?? 0) - (amountMinor ?? 0);
  const exceeds = Boolean(amountMinor) && availableAfter < 0;

  const submit = async () => {
    setError(null);
    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) {
      setError("يرجى كتابة اسم المصروف (حرفان على الأقل).");
      return;
    }
    if (!amountMinor) {
      setError("يرجى إدخال مبلغ صحيح أكبر من صفر.");
      return;
    }
    if (!expenseDate) {
      setError("يرجى تحديد تاريخ المصروف.");
      return;
    }
    if (expenseDate > todayISO()) {
      setError("لا يمكن تسجيل مصروف بتاريخ مستقبلي.");
      return;
    }

    setSaving(true);
    try {
      if (record) {
        await updateExpense({
          id: record.id,
          title: cleanTitle,
          amount_minor: amountMinor,
          expense_date: expenseDate,
          notes: notes.trim() || null,
        });
        toast.success("تم تحديث المصروف بنجاح.");
      } else {
        await createExpense({
          title: cleanTitle,
          amount_minor: amountMinor,
          expense_date: expenseDate,
          notes: notes.trim() || null,
          client_request_id: requestId,
        });
        toast.success("تم تسجيل المصروف بنجاح.");
      }
      onSaved();
      onClose();
    } catch (submitError) {
      setError(errorMessage(submitError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={saving ? () => undefined : onClose}
      title={editing ? "تعديل المصروف" : "تسجيل مصروف"}
      subtitle="لا يمكن أن يتجاوز المصروف الرصيد المتاح في الصندوق."
      footer={
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            إلغاء
          </Button>
          <Button onClick={() => void submit()} loading={saving} disabled={exceeds}>
            {editing ? "حفظ التعديل" : "تسجيل المصروف"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="عنوان المصروف" required htmlFor={`${baseId}-title`}>
          <Input
            id={`${baseId}-title`}
            value={title}
            maxLength={120}
            autoComplete="off"
            placeholder="مثال: مساعدة حالة اجتماعية…"
            leading={<ReceiptText size={17} />}
            invalid={Boolean(error) && title.trim().length < 2}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="المبلغ (أوقية)" required htmlFor={`${baseId}-amount`} hint="MRU">
            <Input
              id={`${baseId}-amount`}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              value={amount}
              invalid={Boolean(error) && !amountMinor}
              leading={<Wallet size={17} />}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
          <Field label="تاريخ المصروف" required htmlFor={`${baseId}-date`}>
            <Input
              id={`${baseId}-date`}
              type="date"
              value={expenseDate}
              min={`${year}-01-01`}
              max={todayISO()}
              onChange={(event) => setExpenseDate(event.target.value)}
            />
          </Field>
        </div>

        <Field label="ملاحظات" htmlFor={`${baseId}-notes`} hint="اختياري — حتى 500 حرف">
          <Textarea
            id={`${baseId}-notes`}
            value={notes}
            maxLength={500}
            placeholder="تفاصيل إضافية عن المصروف…"
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>

        <div
          className={`rounded-2xl px-4 py-3 ${
            exceeds ? "bg-danger-soft/70" : "bg-sage-soft/60"
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12px] font-bold text-muted">الرصيد المتاح بعد الحفظ</span>
            <span
              className={`amount text-[16px] font-extrabold ${
                exceeds ? "text-danger" : "text-forest"
              }`}
            >
              {formatMoney(availableAfter)}
            </span>
          </div>
          {exceeds ? (
            <p className="mt-1 text-[11px] font-semibold leading-5 text-[#a53d3d]">
              المبلغ أكبر من الرصيد المتاح. خفّضي المبلغ أو سجّلي مساهمات أولاً.
            </p>
          ) : null}
        </div>

        {error ? (
          <p className="rounded-2xl bg-danger-soft px-4 py-3 text-[12.5px] font-semibold leading-6 text-[#a53d3d]" role="alert">
            {error}
          </p>
        ) : null}

        {editing && onRequestDelete && record ? (
          <button
            type="button"
            onClick={() => onRequestDelete(record)}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-[12.5px] font-bold text-danger transition hover:bg-danger-soft/60"
          >
            <Trash2 size={16} aria-hidden />
            حذف هذا المصروف
          </button>
        ) : null}
      </div>
    </Sheet>
  );
}
