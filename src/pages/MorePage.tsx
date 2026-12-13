import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ChevronLeft,
  FileBarChart,
  Info,
  LogOut,
  Settings,
  ShieldCheck,
  UserCog,
  Smartphone,
} from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { InstallCard } from "@/components/ui/InstallCard";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useAuth } from "@/contexts/AuthContext";
import { useApp } from "@/contexts/AppContext";
import { usePwa } from "@/contexts/PwaContext";
import { env } from "@/lib/env";
import { formatPhone } from "@/lib/phone";

export function MorePage() {
  const { profile, logout } = useAuth();
  const { settings } = useApp();
  const { installed } = usePwa();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [busy, setBusy] = useState(false);
  const isOwner = profile?.role === "owner";

  const doLogout = async () => {
    setBusy(true);
    try {
      await logout();
    } finally {
      setBusy(false);
      setConfirmLogout(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="المزيد" subtitle="حسابك، التقارير، وإعدادات التطبيق." />

      {profile ? (
        <section className="card-surface overflow-hidden rounded-3xl">
          <div className="relative bg-gradient-to-bl from-forest to-forest-deep px-5 pb-6 pt-5 text-white">
            <div className="absolute inset-0 paper-pattern opacity-25" aria-hidden />
            <div className="relative flex items-center gap-3.5">
              <Avatar name={profile.full_name} size="lg" ring />
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[17px] font-extrabold">{profile.full_name}</h2>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <Badge tone="gold" className="bg-white/12 text-gold">
                    {isOwner ? "مالكة الصندوق" : "مسؤولة"}
                  </Badge>
                  <span className="text-[11px] text-white/60" dir="ltr">
                    {formatPhone(profile.phone)}
                  </span>
                </div>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 divide-x divide-ink/8 text-center rtl:divide-x-reverse">
            <div className="px-3 py-3">
              <p className="text-[10px] font-bold text-muted">الصندوق</p>
              <p className="mt-0.5 truncate text-[12px] font-extrabold text-ink">
                {settings?.community_name ?? "—"}
              </p>
            </div>
            <div className="px-3 py-3">
              <p className="text-[10px] font-bold text-muted">السنة المالية</p>
              <p className="amount mt-0.5 text-[12px] font-extrabold text-ink">
                {settings?.active_financial_year ?? "—"}
              </p>
            </div>
          </div>
        </section>
      ) : null}

      <section className="card-surface overflow-hidden rounded-3xl">
        <MenuLink
          to="/reports"
          icon={<FileBarChart size={19} />}
          label="التقارير"
          description="تقارير شهرية وسنوية، نسخ وواتساب وطباعة"
        />
        {isOwner ? (
          <>
            <MenuLink
              to="/admins"
              icon={<UserCog size={19} />}
              label="إدارة المسؤولات"
              description="الموافقات، الأدوار، وإعادة تعيين الرموز"
            />
            <MenuLink
              to="/settings"
              icon={<Settings size={19} />}
              label="إعدادات الصندوق"
              description="اسم الصندوق والإغلاق السنوي"
            />
          </>
        ) : null}
        <MenuLink
          to="/more"
          icon={<Smartphone size={19} />}
          label="حالة التطبيق"
          description={installed ? "مثبت على هذا الجهاز" : "يعمل من المتصفح"}
          trailing={<Badge tone={installed ? "success" : "muted"}>{installed ? "مثبت" : "متصفح"}</Badge>}
          disabled
        />
      </section>

      <InstallCard />

      <section className="card-surface rounded-3xl p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-sage-soft text-forest">
            <ShieldCheck size={21} aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="text-[14px] font-extrabold text-ink">الأمان والخصوصية</h2>
            <ul className="mt-2 space-y-1.5 text-[11.5px] leading-6 text-muted">
              <li>• الرمز السري يُتحقق منه على الخادم ولا يُحفظ في المتصفح.</li>
              <li>• يتم تذكر رقم الهاتف فقط إذا اخترتِ ذلك عند الدخول.</li>
              <li>• العمليات المالية تُسجَّل ذرياً وتمنع تجاوز رصيد الصندوق.</li>
              <li>• لا يمكن للمشتركات تسجيل الدخول أو رؤية بيانات الصندوق.</li>
              <li>• جلستك تنتهي تلقائياً عند إغلاق الحساب أو انتهاء صلاحيتها.</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="card-surface rounded-3xl p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gold-soft text-[#846432]">
            <Info size={20} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[14px] font-extrabold text-ink">عن التطبيق</h2>
            <p className="mt-1 text-[11.5px] leading-6 text-muted">
              Caisse Sammouga - إدارة مساهمات ومصروفات الصندوق الخيري. النسخة{" "}
              <span dir="ltr">{env.appVersion}</span>.
            </p>
            <p className="mt-2 text-[11px] leading-5 text-muted">
              لاستعادة حساب المالكة أو إعادة تعيين الرمز السري، راجعي دليل الإعداد الآمن المرفق
              بالمشروع.
            </p>
          </div>
        </div>
      </section>

      <Button
        variant="outline"
        fullWidth
        className="border-danger/25 text-danger hover:border-danger/40 hover:bg-danger-soft/50"
        onClick={() => setConfirmLogout(true)}
      >
        <LogOut size={17} aria-hidden />
        تسجيل الخروج
      </Button>

      <ConfirmDialog
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        onConfirm={doLogout}
        loading={busy}
        danger
        title="تسجيل الخروج"
        confirmLabel="خروج"
        description={<p>سيتم إنهاء جلستك على هذا الجهاز. ستحتاجين رقم الهاتف والرمز السري للدخول مجدداً.</p>}
      />
    </div>
  );
}

function MenuLink({
  to,
  icon,
  label,
  description,
  trailing,
  disabled = false,
}: {
  to: string;
  icon: React.ReactNode;
  label: string;
  description: string;
  trailing?: React.ReactNode;
  disabled?: boolean;
}) {
  const inner = (
    <>
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sage-soft text-forest" aria-hidden>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-extrabold text-ink">{label}</span>
        <span className="mt-0.5 block text-[10.5px] leading-5 text-muted">{description}</span>
      </span>
      {trailing ?? <ChevronLeft size={17} className="shrink-0 text-muted/60" aria-hidden />}
    </>
  );

  if (disabled) {
    return <div className="flex items-center gap-3 border-b border-ink/6 px-4 py-3 last:border-b-0">{inner}</div>;
  }

  return (
    <Link
      to={to}
      className="flex items-center gap-3 border-b border-ink/6 px-4 py-3 transition last:border-b-0 hover:bg-canvas"
    >
      {inner}
    </Link>
  );
}
