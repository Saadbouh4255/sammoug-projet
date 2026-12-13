import { useEffect, useState } from "react";
import { KeyRound, LockKeyhole, Phone, ShieldCheck, UserPlus, X } from "lucide-react";
import { BrandMark } from "@/components/ui/BrandMark";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { PinInput } from "@/components/ui/PinInput";
import { Sheet } from "@/components/ui/Sheet";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { completePinReset } from "@/services/auth";
import { errorMessage } from "@/lib/errors";
import { isPhoneValid, normalizePhone } from "@/lib/phone";
import { getRememberedPhone, forgetPhone, rememberPhone } from "@/lib/rememberedPhone";

export function LoginPage() {
  const { login, notice, setNotice } = useAuth();
  const toast = useToast();
  const remembered = getRememberedPhone();

  const [phone, setPhone] = useState(remembered ?? "");
  const [pin, setPin] = useState("");
  const [remember, setRemember] = useState(Boolean(remembered));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<string | null>(null);

  const [registerOpen, setRegisterOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setInfo(null);
    setNotice(null);
    const cleanPhone = normalizePhone(phone);
    if (!isPhoneValid(cleanPhone)) {
      setError("يرجى إدخال رقم هاتف صحيح (8 إلى 15 رقماً).");
      return;
    }
    if (pin.length !== 4) {
      setError("أدخلي الرمز السري المكوّن من 4 أرقام.");
      return;
    }
    setBusy(true);
    try {
      await login(cleanPhone, pin);
      if (remember) rememberPhone(cleanPhone);
      else forgetPhone();
    } catch (loginError) {
      setError(errorMessage(loginError));
      setPin("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-dvh overflow-hidden bg-canvas">
      <div className="relative overflow-hidden rounded-b-[2.5rem] bg-forest px-5 pb-14 pt-[max(env(safe-area-inset-top),1rem)] text-white shadow-[0_24px_50px_-30px_rgba(40,84,63,0.8)] sm:rounded-b-[3rem]">
        <div className="absolute inset-0 paper-pattern opacity-40" aria-hidden />
        <div className="absolute -end-16 -top-24 size-64 rounded-full bg-[#3f6b53] blur-3xl" aria-hidden />
        <div className="absolute -bottom-20 -start-16 size-56 rounded-full bg-[#1c3d2d] blur-3xl" aria-hidden />
        <div
          className="absolute end-6 top-20 size-24 rounded-full border border-gold/25"
          aria-hidden
        />
        <div className="relative mx-auto max-w-md">
          <BrandMark tone="light" size="lg" subtitle />
          <div className="mt-8">
            <p className="text-[11px] font-bold tracking-wide text-gold">بسم الله الرحمن الرحيم</p>
            <h1 className="mt-2 text-[27px] font-extrabold leading-10 tracking-together">
              معاً، نرعى
              <br />
              Caisse Sammouga
            </h1>
            <p className="mt-2 max-w-xs text-[12.5px] leading-6 text-white/65">
              مساحة آمنة لإدارة مساهمات الصندوق الخيري ومصروفاته، بشفافية ووضوح.
            </p>
          </div>
        </div>
      </div>

      <main className="relative mx-auto -mt-8 w-full max-w-md px-4 pb-12">
        {notice ? (
          <div
            className="mb-3 flex items-start gap-2.5 rounded-2xl border border-gold/35 bg-gold-soft px-4 py-3 text-[12.5px] font-semibold leading-6 text-[#6f5424] shadow-sm"
            role="status"
          >
            <ShieldCheck size={18} className="mt-0.5 shrink-0" aria-hidden />
            <p className="flex-1">{notice}</p>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="إغلاق التنبيه"
              className="grid size-7 shrink-0 place-items-center rounded-full text-[#6f5424]/70 transition hover:bg-white/40"
            >
              <X size={14} />
            </button>
          </div>
        ) : null}

        {info ? (
          <div className="mb-3 flex items-start gap-2.5 rounded-2xl border border-success/20 bg-[#e9f3ed] px-4 py-3 text-[12.5px] font-semibold leading-6 text-[#2f6f4b]" role="status">
            <ShieldCheck size={18} className="mt-0.5 shrink-0" aria-hidden />
            <p className="flex-1">{info}</p>
          </div>
        ) : null}

        <section className="card-surface rounded-[1.75rem] p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[18px] font-extrabold text-ink">تسجيل الدخول</h2>
              <p className="mt-0.5 text-[12px] text-muted">للإدارة فقط — برقم الهاتف والرمز السري.</p>
            </div>
            <span className="grid size-11 place-items-center rounded-2xl bg-sage-soft text-forest">
              <LockKeyhole size={21} aria-hidden />
            </span>
          </div>

          <form className="mt-5 space-y-4" onSubmit={(event) => void submit(event)} noValidate>
            <Field label="رقم الهاتف" required htmlFor="login-phone">
              <Input
                id="login-phone"
                value={phone}
                inputMode="tel"
                autoComplete="tel"
                placeholder="مثال: 44 00 00 00"
                leading={<Phone size={17} />}
                invalid={Boolean(error) && !isPhoneValid(phone)}
                onChange={(event) => setPhone(event.target.value)}
              />
            </Field>

            <div className="space-y-2">
              <span className="block text-[13px] font-bold text-ink">
                الرمز السري <span className="text-danger">*</span>
              </span>
              <PinInput
                value={pin}
                onChange={setPin}
                autoFocus={Boolean(remembered)}
                disabled={busy}
                invalid={Boolean(error) && pin.length !== 4}
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 text-[12px] font-semibold text-muted">
              <input
                type="checkbox"
                checked={remember}
                onChange={(event) => setRemember(event.target.checked)}
                className="size-4 rounded border-ink/25 accent-[#28543f]"
              />
              تذكّر رقم الهاتف على هذا الجهاز (الرمز السري لا يُحفظ أبداً)
            </label>

            {error ? (
              <p className="rounded-2xl bg-danger-soft px-4 py-3 text-[12.5px] font-semibold leading-6 text-[#a53d3d]" role="alert">
                {error}
              </p>
            ) : null}

            <Button type="submit" size="lg" fullWidth loading={busy}>
              دخول إلى الصندوق
            </Button>
          </form>

          <div className="mt-4 flex flex-col items-center gap-2.5 border-t border-ink/7 pt-4">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setResetOpen(true);
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 text-[12.5px] font-bold text-forest transition hover:bg-sage-soft/60"
            >
              <KeyRound size={15} aria-hidden />
              نسيتِ الرمز السري؟
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setRegisterOpen(true);
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 text-[12.5px] font-bold text-muted transition hover:bg-canvas hover:text-forest"
            >
              <UserPlus size={15} aria-hidden />
              إنشاء حساب جديد للإدارة
            </button>
          </div>
        </section>

        <p className="mx-auto mt-5 flex max-w-xs items-start justify-center gap-1.5 text-center text-[10.5px] leading-5 text-muted">
          <ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden />
          حسابك محمي برمز سري من 4 أرقام، ويُتحقق منه على الخادم فقط. لا يمكن للمشتركات تسجيل الدخول.
        </p>
      </main>

      <RegisterSheet
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        defaultPhone={phone}
        onRegistered={(message, nextPhone) => {
          setRegisterOpen(false);
          setInfo(message);
          setPhone(nextPhone);
          setPin("");
        }}
      />

      <ResetSheet
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        defaultPhone={phone}
        onDone={(message, nextPhone) => {
          setResetOpen(false);
          setInfo(message);
          setPhone(nextPhone);
          setPin("");
          toast.success("تم تعيين الرمز السري. يمكنك تسجيل الدخول الآن.");
        }}
      />
    </div>
  );
}

function RegisterSheet({
  open,
  onClose,
  defaultPhone,
  onRegistered,
}: {
  open: boolean;
  onClose: () => void;
  defaultPhone: string;
  onRegistered: (message: string, phone: string) => void;
}) {
  const { register } = useAuth();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState(defaultPhone);
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPhone(defaultPhone);
    setError(null);
  }, [open, defaultPhone]);

  const submit = async () => {
    setError(null);
    const cleanPhone = normalizePhone(phone);
    if (fullName.trim().length < 2) {
      setError("يرجى إدخال الاسم الكامل.");
      return;
    }
    if (!isPhoneValid(cleanPhone)) {
      setError("يرجى إدخال رقم هاتف صحيح.");
      return;
    }
    if (pin.length !== 4) {
      setError("الرمز السري يجب أن يتكون من 4 أرقام.");
      return;
    }
    if (pin !== confirm) {
      setError("الرمزان السريان غير متطابقين.");
      return;
    }
    setBusy(true);
    try {
      const message = await register({
        full_name: fullName.trim(),
        phone: cleanPhone,
        pin,
        pin_confirm: confirm,
      });
      onRegistered(message, cleanPhone);
      setFullName("");
      setPin("");
      setConfirm("");
    } catch (registerError) {
      setError(errorMessage(registerError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={busy ? () => undefined : onClose}
      title="طلب حساب للإدارة"
      subtitle="يُراجع الطلب من مالكة الصندوق قبل التفعيل."
      footer={
        <Button fullWidth onClick={() => void submit()} loading={busy}>
          إرسال طلب الحساب
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="الاسم الكامل" required>
          <Input
            value={fullName}
            maxLength={80}
            autoComplete="name"
            placeholder="الاسم الكامل…"
            onChange={(event) => setFullName(event.target.value)}
          />
        </Field>
        <Field label="رقم الهاتف" required>
          <Input
            value={phone}
            inputMode="tel"
            autoComplete="tel"
            placeholder="8 إلى 15 رقماً"
            leading={<Phone size={17} />}
            onChange={(event) => setPhone(event.target.value)}
          />
        </Field>
        <div className="space-y-2">
          <span className="text-[13px] font-bold text-ink">الرمز السري (4 أرقام)</span>
          <PinInput value={pin} onChange={setPin} disabled={busy} />
        </div>
        <div className="space-y-2">
          <span className="text-[13px] font-bold text-ink">تأكيد الرمز السري</span>
          <PinInput
            value={confirm}
            onChange={setConfirm}
            disabled={busy}
            invalid={Boolean(error) && confirm.length === 4 && pin !== confirm}
          />
        </div>
        <p className="rounded-2xl bg-canvas px-4 py-3 text-[11.5px] leading-6 text-muted">
          اختاري رمزاً لا يسهل تخمينه (مثل 1234 أو 0000). لا تشاركيه مع أي شخص. يمكن للمالكة
          إعادة تعيينه لاحقاً عند الحاجة.
        </p>
        {error ? (
          <p className="rounded-2xl bg-danger-soft px-4 py-3 text-[12.5px] font-semibold leading-6 text-[#a53d3d]" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}

function ResetSheet({
  open,
  onClose,
  defaultPhone,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  defaultPhone: string;
  onDone: (message: string, phone: string) => void;
}) {
  const [phone, setPhone] = useState(defaultPhone);
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPhone(defaultPhone);
    setError(null);
  }, [open, defaultPhone]);

  const submit = async () => {
    setError(null);
    const cleanPhone = normalizePhone(phone);
    if (!isPhoneValid(cleanPhone)) {
      setError("يرجى إدخال رقم هاتف صحيح.");
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      setError("أدخلي رمز التحقق المكوّن من 6 أرقام.");
      return;
    }
    if (pin.length !== 4) {
      setError("الرمز السري الجديد يجب أن يتكون من 4 أرقام.");
      return;
    }
    if (pin !== confirm) {
      setError("الرمزان السريان غير متطابقين.");
      return;
    }
    setBusy(true);
    try {
      const message = await completePinReset({
        phone: cleanPhone,
        code,
        new_pin: pin,
        pin_confirm: confirm,
      });
      onDone(message, cleanPhone);
      setCode("");
      setPin("");
      setConfirm("");
    } catch (resetError) {
      setError(errorMessage(resetError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={busy ? () => undefined : onClose}
      title="إعادة تعيين الرمز السري"
      subtitle="تحتاجين إلى رمز تحقق من مالكة الصندوق."
      footer={
        <Button fullWidth onClick={() => void submit()} loading={busy}>
          تعيين الرمز الجديد
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-gold/30 bg-gold-soft/60 px-4 py-3 text-[11.5px] leading-6 text-[#6f5424]">
          اطلبي من مالكة الصندوق رمز تحقق من 6 أرقام عبر صفحة «المسؤولات». الرمز صالح لمدة 30
          دقيقة ويُستخدم مرة واحدة.
        </div>
        <Field label="رقم الهاتف" required>
          <Input
            value={phone}
            inputMode="tel"
            autoComplete="tel"
            placeholder="رقم هاتف الحساب"
            leading={<Phone size={17} />}
            onChange={(event) => setPhone(event.target.value)}
          />
        </Field>
        <Field label="رمز التحقق (6 أرقام)" required>
          <Input
            value={code}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="000000"
            className="text-center text-lg font-extrabold tracking-[0.4em]"
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
          />
        </Field>
        <div className="space-y-2">
          <span className="text-[13px] font-bold text-ink">الرمز السري الجديد</span>
          <PinInput value={pin} onChange={setPin} disabled={busy} />
        </div>
        <div className="space-y-2">
          <span className="text-[13px] font-bold text-ink">تأكيد الرمز الجديد</span>
          <PinInput
            value={confirm}
            onChange={setConfirm}
            disabled={busy}
            invalid={Boolean(error) && confirm.length === 4 && pin !== confirm}
          />
        </div>
        {error ? (
          <p className="rounded-2xl bg-danger-soft px-4 py-3 text-[12.5px] font-semibold leading-6 text-[#a53d3d]" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}
