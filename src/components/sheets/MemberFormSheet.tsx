import { useEffect, useId, useState } from "react";
import { CalendarDays, Phone, UserRound } from "lucide-react";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { useToast } from "@/contexts/ToastContext";
import { createMember, updateMember } from "@/services/api";
import { errorMessage } from "@/lib/errors";
import { isPhoneValid, normalizePhone } from "@/lib/phone";
import { todayISO } from "@/lib/format";
import { normalizeSearchText } from "@/lib/search";
import type { MemberOverview } from "@/types";

interface MemberFormSheetProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  member?: MemberOverview | null;
  existingMembers?: MemberOverview[];
}

export function MemberFormSheet({ open, onClose, onSaved, member, existingMembers }: MemberFormSheetProps) {
  const toast = useToast();
  const baseId = useId();
  const editing = Boolean(member);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [joinedAt, setJoinedAt] = useState(todayISO());
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);
    setFullName(member?.full_name ?? "");
    setPhone(member?.phone ?? "");
    setJoinedAt(member?.joined_at ?? todayISO());
    setNotes(member?.notes ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, member?.id]);

  const submit = async () => {
    setError(null);
    const name = fullName.trim();
    if (name.length < 2) {
      setError("يرجى إدخال اسم المشتركة (حرفين على الأقل).");
      return;
    }
    if (name.length > 80) {
      setError("الاسم طويل جداً. الحد الأقصى 80 حرفاً.");
      return;
    }
    const cleanPhone = normalizePhone(phone);
    // Duplicate checks (excluding the member being edited): normalized
    // phone numbers and normalized names must be unique. The database
    // unique indexes enforce the same rules for simultaneous requests.
    const membersList = existingMembers ?? [];
    const memberToExclude = member?.id;
    if (cleanPhone) {
      const phoneExists = membersList.some(
        (m: MemberOverview) =>
          m.id !== memberToExclude && normalizePhone(m.phone ?? "") === cleanPhone,
      );
      if (phoneExists) {
        setError("رقم الهاتف هذا مسجل مسبقًا");
        return;
      }
    }
    const normalizedName = normalizeSearchText(name);
    const nameExists = membersList.some(
      (m: MemberOverview) =>
        m.id !== memberToExclude && normalizeSearchText(m.full_name) === normalizedName,
    );
    if (nameExists) {
      setError("هذا الاسم مسجل مسبقًا");
      return;
    }
    if (phone.trim() && !isPhoneValid(cleanPhone)) {
      setError("رقم الهاتف غير صالح. أدخلي من 8 إلى 15 رقماً.");
      return;
    }
    if (!joinedAt) {
      setError("يرجى تحديد تاريخ الانضمام.");
      return;
    }
    if (joinedAt > todayISO()) {
      setError("لا يمكن أن يكون تاريخ الانضمام في المستقبل.");
      return;
    }

    setSaving(true);
    try {
      if (member) {
        await updateMember(member.id, {
          full_name: name,
          phone: cleanPhone || null,
          joined_at: joinedAt,
          notes: notes.trim() || null,
        });
        toast.success("تم تحديث بيانات المشتركة.");
      } else {
        await createMember({
          full_name: name,
          phone: cleanPhone || null,
          joined_at: joinedAt,
          notes: notes.trim() || null,
        });
        toast.success("تمت إضافة المشتركة بنجاح.");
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
      title={editing ? "تعديل بيانات المشتركة" : "إضافة مشتركة"}
      subtitle={editing ? undefined : "المشتركات لا يسجّلن دخولاً؛ البيانات تُدار من الإدارة."}
      footer={
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            إلغاء
          </Button>
          <Button onClick={() => void submit()} loading={saving}>
            {editing ? "حفظ التعديل" : "إضافة المشتركة"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="الاسم الكامل" required htmlFor={`${baseId}-name`}>
          <Input
            id={`${baseId}-name`}
            value={fullName}
            maxLength={80}
            autoComplete="off"
            placeholder="اسم المشتركة…"
            leading={<UserRound size={17} />}
            invalid={Boolean(error) && fullName.trim().length < 2}
            onChange={(event) => setFullName(event.target.value)}
          />
        </Field>

        <Field label="رقم الهاتف" htmlFor={`${baseId}-phone`} hint="اختياري">
          <Input
            id={`${baseId}-phone`}
            value={phone}
            inputMode="tel"
            autoComplete="tel"
            placeholder="8 إلى 15 رقماً"
            leading={<Phone size={17} />}
            invalid={Boolean(error) && Boolean(phone.trim()) && !isPhoneValid(phone)}
            onChange={(event) => setPhone(event.target.value)}
          />
        </Field>

        <Field label="تاريخ الانضمام" required htmlFor={`${baseId}-joined`} hint="يحدد أهليتها للشهور اللاحقة">
          <Input
            id={`${baseId}-joined`}
            type="date"
            value={joinedAt}
            max={todayISO()}
            leading={<CalendarDays size={17} />}
            onChange={(event) => setJoinedAt(event.target.value)}
          />
        </Field>

        <Field label="ملاحظات" htmlFor={`${baseId}-notes`} hint="اختياري — حتى 500 حرف">
          <Textarea
            id={`${baseId}-notes`}
            value={notes}
            maxLength={500}
            placeholder="معلومات مفيدة عن المشتركة…"
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>

        {error ? (
          <p className="rounded-2xl bg-danger-soft px-4 py-3 text-[12.5px] font-semibold leading-6 text-[#a53d3d]" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}