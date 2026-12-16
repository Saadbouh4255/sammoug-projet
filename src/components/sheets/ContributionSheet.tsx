import { useEffect, useId, useMemo, useState } from "react";
import { Trash2, UserRound, Wallet } from "lucide-react";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { MemberPicker } from "@/components/ui/MemberPicker";
import { useToast } from "@/contexts/ToastContext";
import { createContribution, updateContribution } from "@/services/api";
import { defaultPaymentDate, newRequestId } from "@/lib/ids";
import { errorMessage } from "@/lib/errors";
import { MONTHS, formatMoney, minorToInput, parseAmountToMinor } from "@/lib/format";
import type { ContributionRecord, MemberBasic } from "@/types";

interface ContributionSheetProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  year: number;
  month: number;
  members: MemberBasic[];
  membersLoading?: boolean;
  presetMember?: MemberBasic | null;
  record?: ContributionRecord | null;
  onRequestDelete?: (record: ContributionRecord) => void;
  /** When editing, ask for confirmation before applying an amount change. */
  confirmAmountChange?: boolean;
}

export function ContributionSheet({
  open,
  onClose,
  onSaved,
  year,
  month,
  members,
  membersLoading = false,
  presetMember,
  record,
  onRequestDelete,
  confirmAmountChange = false,
}: ContributionSheetProps) {
  const toast = useToast();
  const baseId = useId();
  const editing = Boolean(record);

  const [memberId, setMemberId] = useState("");
  const [amount, setAmount] = useState("");
  const [targetMonth, setTargetMonth] = useState(month);
  const [targetYear, setTargetYear] = useState(year);
  const [paymentDate, setPaymentDate] = useState(defaultPaymentDate(year));
  const [notes, setNotes] = useState("");
  const [requestId, setRequestId] = useState(newRequestId());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);
    setPickerOpen(false);
    setConfirmOpen(false);
    setRequestId(newRequestId());
    if (record) {
      setMemberId(record.member_id);
      setAmount(minorToInput(record.amount_minor));
      setTargetMonth(record.contribution_month);
      setTargetYear(record.financial_year);
      setPaymentDate(record.payment_date);
      setNotes(record.notes ?? "");
      return;
    }
    setMemberId(presetMember?.id ?? "");
    setAmount("");
    setTargetMonth(month);
    setTargetYear(year);
    setPaymentDate(defaultPaymentDate(year));
    setNotes("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record?.id, presetMember?.id]);

  const selectedMember = useMemo<MemberBasic | null>(() => {
    if (record) {
      const found = members.find((member) => member.id === record.member_id);
      if (found) return found;
      return {
        id: record.member_id,
        full_name: record.member?.full_name ?? "مشتركة",
        phone: null,
        joined_at: "",
        is_active: true,
      };
    }
    return members.find((member) => member.id === memberId) ?? presetMember ?? null;
  }, [members, memberId, presetMember, record]);

  const amountMinor = parseAmountToMinor(amount);

  const submit = async () => {
    setError(null);
    if (!memberId) {
      setError("يرجى اختيار المشتركة أولاً.");
      return;
    }
    if (!amountMinor) {
      setError("يرجى إدخال مبلغ صحيح أكبر من صفر.");
      return;
    }
    if (!paymentDate) {
      setError("يرجى تحديد تاريخ الدفع.");
      return;
    }

    if (record && confirmAmountChange && amountMinor !== record.amount_minor) {
      setConfirmOpen(true);
      return;
    }
    await doSubmit();
  };

  const doSubmit = async () => {
    if (!amountMinor || !memberId || !paymentDate) return;
    setSaving(true);
    try {
      if (record) {
        await updateContribution({
          id: record.id,
          amount_minor: amountMinor,
          month: targetMonth,
          financial_year: record.financial_year,
          payment_date: paymentDate,
          notes: notes.trim() || null,
        });
        toast.success("تم تحديث المساهمة بنجاح.");
      } else {
        await createContribution({
          member_id: memberId,
          amount_minor: amountMinor,
          month: targetMonth,
          financial_year: targetYear,
          payment_date: paymentDate,
          notes: notes.trim() || null,
          client_request_id: requestId,
        });
        toast.success("تم تسجيل المساهمة بنجاح.");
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
    <>
      <Sheet
        open={open}
        onClose={saving ? () => undefined : onClose}
        title={editing ? "تعديل المساهمة" : "تسجيل مساهمة"}
        subtitle="يمكن تسجيل أكثر من مساهمة للمشتركة نفسها في الشهر."
        footer={
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              إلغاء
            </Button>
            <Button onClick={() => void submit()} loading={saving}>
              {editing ? "حفظ التعديل" : "تسجيل المساهمة"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Field label="المشتركة" required htmlFor={`${baseId}-member`}>
            <button
              id={`${baseId}-member`}
              type="button"
              disabled={editing}
              onClick={() => setPickerOpen(true)}
              className="flex min-h-12 w-full items-center gap-3 rounded-2xl border border-ink/10 bg-white px-4 text-start transition hover:border-forest/30 disabled:bg-canvas"
            >
              {selectedMember ? (
                <>
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sage-soft text-forest">
                    <UserRound size={17} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-bold text-ink">
                      {selectedMember.full_name}
                    </span>
                    <span className="block text-[11px] text-muted">
                      {selectedMember.is_active ? "مشتركة نشطة" : "مشتركة مؤرشفة"}
                    </span>
                  </span>
                  {!editing ? <span className="text-[11px] font-bold text-forest">تغيير</span> : null}
                </>
              ) : (
                <span className="text-[13px] text-muted">اضغطي لاختيار المشتركة…</span>
              )}
            </button>
          </Field>

          <div className="grid gap-4 sm:grid-cols-3">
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
            <Field label="شهر المساهمة" required htmlFor={`${baseId}-month`}>
              <Select
                id={`${baseId}-month`}
                value={targetMonth}
                onChange={(event) => setTargetMonth(Number(event.target.value))}
              >
                {MONTHS.map((name, index) => (
                  <option key={name} value={index + 1}>
                    {name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="السنة المالية"
              required
              htmlFor={`${baseId}-year`}
              hint={editing ? "سنة التخصيص لا تتغير بعد التسجيل" : "دفعة مقدمة للسنة القادمة عند اختيارها"}
            >
              <Select
                id={`${baseId}-year`}
                value={targetYear}
                disabled={editing}
                onChange={(event) => setTargetYear(Number(event.target.value))}
              >
                {Array.from(new Set([year, year + 1, targetYear]))
                  .sort((a, b) => a - b)
                  .map((y) => (
                    <option key={y} value={y}>
                      {y === year ? `${y} (الحالية)` : y === year + 1 ? `${y} (دفعة مقدمة)` : y}
                    </option>
                  ))}
              </Select>
            </Field>
          </div>

          <Field label="تاريخ الدفع" required htmlFor={`${baseId}-date`}>
            <Input
              id={`${baseId}-date`}
              type="date"
              value={paymentDate}
              min={`${year}-01-01`}
              max={`${year}-12-31`}
              onChange={(event) => setPaymentDate(event.target.value)}
            />
          </Field>

          <Field label="ملاحظات" htmlFor={`${baseId}-notes`} hint="اختياري — حتى 500 حرف">
            <Textarea
              id={`${baseId}-notes`}
              value={notes}
              maxLength={500}
              placeholder="مثال: دفعة شهر يناير عن طريق التحويل…"
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>

          {amountMinor ? (
            <div className="flex items-center justify-between rounded-2xl bg-sage-soft/60 px-4 py-3">
              <span className="text-[12px] font-bold text-muted">قيمة المساهمة</span>
              <span className="amount text-[16px] font-extrabold text-forest">
                {formatMoney(amountMinor)}
              </span>
            </div>
          ) : null}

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
              حذف هذه المساهمة
            </button>
          ) : null}
        </div>
      </Sheet>

      {record ? (
        <ConfirmDialog
          open={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          onConfirm={async () => {
            setConfirmOpen(false);
            await doSubmit();
          }}
          loading={saving}
          title="تأكيد تعديل مبلغ المساهمة"
          confirmLabel="حفظ التعديل"
          description={
            <div className="space-y-2">
              <p>
                سيتم تعديل مساهمة{" "}
                <span className="font-bold text-ink">{selectedMember?.full_name ?? "المشتركة"}</span>
              </p>
              <p>
                من <span className="amount font-bold text-danger">{formatMoney(record.amount_minor)}</span>{" "}
                إلى <span className="amount font-bold text-forest">{amountMinor ? formatMoney(amountMinor) : "—"}</span>
              </p>
              <p className="text-[12.5px]">
                سيتم تحديث رصيد الصندوق والمجاميع الشهرية والتقارير تلقائياً، وسيُسجَّل هذا التعديل في سجل
                التدقيق.
              </p>
            </div>
          }
        />
      ) : null}

      <MemberPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        members={members}
        loading={membersLoading}
        selectedId={memberId}
        onSelect={(member) => setMemberId(member.id)}
      />
    </>
  );
}
