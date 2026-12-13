import { useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  KeyRound,
  Shield,
  ShieldCheck,
  ShieldX,
  UserCheck,
  UserRound,
  UserX,
} from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingBlock } from "@/components/ui/Spinner";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { MetricTile } from "@/components/ui/MetricTile";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { useQuery } from "@/hooks/useQuery";
import {
  listAdmins,
  manageAdmin,
  requestPinReset,
  setAdminRole,
  type AdminAction,
} from "@/services/api";
import { copyToClipboard } from "@/lib/download";
import { errorMessage } from "@/lib/errors";
import { formatDate, formatDateTime } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import type { AccountStatus, AdminAccount, PinResetCode } from "@/types";
import { ForbiddenPage } from "./ForbiddenPage";

const STATUS_LABEL: Record<AccountStatus, string> = {
  pending: "بانتظار الموافقة",
  approved: "معتمدة",
  disabled: "موقوفة",
  rejected: "مرفوضة",
};

const STATUS_TONE: Record<AccountStatus, "gold" | "success" | "danger" | "muted"> = {
  pending: "gold",
  approved: "success",
  disabled: "danger",
  rejected: "muted",
};

export function AdminsPage() {
  const { profile } = useAuth();
  const toast = useToast();
  const [selected, setSelected] = useState<AdminAccount | null>(null);
  const [actionTarget, setActionTarget] = useState<{ admin: AdminAccount; action: AdminAction } | null>(
    null,
  );
  const [roleTarget, setRoleTarget] = useState<AdminAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetCode, setResetCode] = useState<PinResetCode | null>(null);

  const query = useQuery(() => listAdmins(), `admins:${profile?.id ?? "anon"}`);

  const admins = query.data ?? [];
  const pending = useMemo(() => admins.filter((admin) => admin.status === "pending"), [admins]);
  const others = useMemo(() => admins.filter((admin) => admin.status !== "pending"), [admins]);
  const owners = admins.filter((admin) => admin.role === "owner").length;
  const approved = admins.filter((admin) => admin.status === "approved").length;

  if (profile?.role !== "owner") {
    return (
      <ForbiddenPage message="إدارة الحسابات والأدوار متاحة لمالكة الصندوق فقط، حفاظاً على صلاحيات الوصول." />
    );
  }

  const performAction = async () => {
    if (!actionTarget) return;
    setBusy(true);
    try {
      await manageAdmin(actionTarget.admin.id, actionTarget.action);
      toast.success(actionMessage(actionTarget.action));
      setActionTarget(null);
      setSelected(null);
      query.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const performRoleChange = async () => {
    if (!roleTarget) return;
    setBusy(true);
    try {
      const nextRole = roleTarget.role === "owner" ? "admin" : "owner";
      await setAdminRole(roleTarget.id, nextRole);
      toast.success(nextRole === "owner" ? "تمت ترقية الحساب إلى مالكة." : "تم تعيين الحساب كمسؤولة.");
      setRoleTarget(null);
      setSelected(null);
      query.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const generateReset = async (admin: AdminAccount) => {
    setResetBusy(true);
    try {
      const code = await requestPinReset(admin.id);
      setSelected(null);
      setResetCode(code);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setResetBusy(false);
    }
  };

  const copyCode = async () => {
    if (!resetCode) return;
    const ok = await copyToClipboard(resetCode.code);
    if (ok) toast.success("تم نسخ الرمز.");
    else toast.error("تعذر النسخ. اكتبي الرمز يدوياً.");
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="إدارة المسؤولات"
        subtitle="طلبات الانضمام، الأدوار، والوصول إلى الحسابات."
      />

      <div className="grid grid-cols-3 gap-2.5">
        <MetricTile label="بانتظار الموافقة" value={pending.length} tone="gold" icon={<Clock size={15} />} />
        <MetricTile label="حسابات معتمدة" value={approved} tone="success" icon={<UserCheck size={15} />} />
        <MetricTile label="مالكات الصندوق" value={owners} tone="default" icon={<Crown size={15} />} />
      </div>

      {query.error && !query.data ? (
        <ErrorState message={query.error} onRetry={query.reload} />
      ) : query.loading && !query.data ? (
        <LoadingBlock rows={4} />
      ) : (
        <>
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h2 className="text-[14.5px] font-extrabold text-ink">طلبات الانضمام</h2>
              {pending.length > 0 ? <Badge tone="gold">{pending.length} طلب</Badge> : null}
            </div>
            {pending.length === 0 ? (
              <EmptyState
                title="لا توجد طلبات جديدة"
                description="ستظهر هنا طلبات الحسابات الجديدة بعد إنشائها من شاشة الدخول."
                icon={<CheckCircle2 size={23} />}
                className="py-7"
              />
            ) : (
              <ul className="space-y-2">
                {pending.map((admin) => (
                  <li key={admin.id} className="card-surface rounded-2xl p-3.5">
                    <div className="flex items-center gap-3">
                      <Avatar name={admin.full_name} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-extrabold text-ink">{admin.full_name}</p>
                        <p className="mt-0.5 text-[10.5px] text-muted" dir="ltr">
                          {formatPhone(admin.phone)}
                        </p>
                        <p className="mt-0.5 text-[10px] text-muted">طلب بتاريخ {formatDate(admin.created_at)}</p>
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <Button
                        size="sm"
                        onClick={() => setActionTarget({ admin, action: "approve" })}
                      >
                        <Check size={15} aria-hidden />
                        اعتماد
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-danger/25 text-danger hover:bg-danger-soft/50"
                        onClick={() => setActionTarget({ admin, action: "reject" })}
                      >
                        <ShieldX size={15} aria-hidden />
                        رفض
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-2.5">
            <h2 className="px-0.5 text-[14.5px] font-extrabold text-ink">كل الحسابات</h2>
            {others.length === 0 ? (
              <EmptyState title="لا توجد حسابات أخرى" icon={<UserRound size={23} />} />
            ) : (
              <ul className="space-y-1.5">
                {others.map((admin) => {
                  const isSelf = admin.id === profile?.id;
                  return (
                    <li key={admin.id}>
                      <button
                        type="button"
                        onClick={() => setSelected(admin)}
                        className="card-surface flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-start transition hover:border-forest/20 active:scale-[0.995]"
                      >
                        <Avatar name={admin.full_name} muted={admin.status !== "approved"} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-[13.5px] font-extrabold text-ink">
                              {admin.full_name}
                            </span>
                            {isSelf ? <Badge tone="outline">أنتِ</Badge> : null}
                            {admin.role === "owner" ? (
                              <Crown size={13} className="shrink-0 text-gold" aria-label="مالكة" />
                            ) : null}
                          </span>
                          <span className="mt-0.5 block text-[10.5px] text-muted" dir="ltr">
                            {formatPhone(admin.phone)}
                          </span>
                        </span>
                        <Badge tone={STATUS_TONE[admin.status]}>{STATUS_LABEL[admin.status]}</Badge>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}

      <Sheet
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.full_name}
        subtitle={selected ? `${selected.role === "owner" ? "مالكة الصندوق" : "مسؤولة"} • ${STATUS_LABEL[selected.status]}` : undefined}
      >
        {selected ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-2xl bg-sage-soft/50 p-3.5">
              <Avatar name={selected.full_name} size="lg" muted={selected.status !== "approved"} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-extrabold text-ink">{selected.full_name}</p>
                <p className="mt-0.5 text-[11px] text-muted" dir="ltr">
                  {formatPhone(selected.phone)}
                </p>
                <p className="mt-0.5 text-[10.5px] text-muted">منذ {formatDate(selected.created_at)}</p>
              </div>
            </div>

            {selected.id === profile?.id ? (
              <p className="rounded-2xl bg-canvas px-4 py-3 text-[11.5px] leading-6 text-muted">
                هذا حسابك. لحماية الصندوق، لا يمكنك تعديل دورك أو إيقاف حسابك من هنا.
              </p>
            ) : (
              <div className="space-y-2">
                {selected.status === "pending" ? (
                  <ActionRow
                    icon={<Check size={18} />}
                    title="اعتماد الحساب"
                    description="السماح لهذا الحساب بالدخول وإدارة الصندوق."
                    onClick={() => setActionTarget({ admin: selected, action: "approve" })}
                  />
                ) : null}
                {selected.status === "approved" ? (
                  <ActionRow
                    icon={<UserX size={18} />}
                    title="إيقاف الحساب"
                    description="منع الدخول فوراً مع الحفاظ على السجل."
                    danger
                    onClick={() => setActionTarget({ admin: selected, action: "disable" })}
                  />
                ) : (
                  <ActionRow
                    icon={<UserCheck size={18} />}
                    title="استعادة الحساب"
                    description="إعادة تفعيل الوصول إلى الصندوق."
                    onClick={() => setActionTarget({ admin: selected, action: "restore" })}
                  />
                )}

                {selected.status === "pending" ? (
                  <ActionRow
                    icon={<ShieldX size={18} />}
                    title="رفض الطلب"
                    description="إبقاء الحساب دون صلاحية دخول."
                    danger
                    onClick={() => setActionTarget({ admin: selected, action: "reject" })}
                  />
                ) : null}

                <ActionRow
                  icon={selected.role === "owner" ? <Shield size={18} /> : <Crown size={18} />}
                  title={selected.role === "owner" ? "تعيين كمسؤولة" : "ترقية إلى مالكة"}
                  description={
                    selected.role === "owner"
                      ? "سحب صلاحيات المالكة مع إبقاء الحساب معتمداً."
                      : "منح كامل صلاحيات المالكة، بما فيها الإغلاق السنوي."
                  }
                  onClick={() => setRoleTarget(selected)}
                />

                {selected.role !== "owner" ? (
                  <ActionRow
                    icon={<KeyRound size={18} />}
                    title="إنشاء رمز إعادة تعيين"
                    description="رمز من 6 أرقام صالح 30 دقيقة لتغيير الرمز السري."
                    disabled={resetBusy}
                    onClick={() => void generateReset(selected)}
                  />
                ) : null}
              </div>
            )}

            <p className="flex items-start gap-1.5 text-[10.5px] leading-5 text-muted">
              <ShieldCheck size={13} className="mt-0.5 shrink-0" aria-hidden />
              كل إجراء يُسجّل في سجل الأمان مع هوية المنفّذة.
            </p>
          </div>
        ) : null}
      </Sheet>

      <ConfirmDialog
        open={Boolean(actionTarget)}
        onClose={() => setActionTarget(null)}
        onConfirm={performAction}
        loading={busy}
        danger={
          actionTarget?.action === "disable" || actionTarget?.action === "reject"
        }
        title={actionTarget ? actionTitle(actionTarget.action) : ""}
        confirmLabel={actionTarget ? actionLabel(actionTarget.action) : "تأكيد"}
        description={
          actionTarget ? (
            <p>
              {actionDescription(actionTarget.action)}{" "}
              <span className="font-bold text-ink">{actionTarget.admin.full_name}</span>.
            </p>
          ) : null
        }
      />

      <ConfirmDialog
        open={Boolean(roleTarget)}
        onClose={() => setRoleTarget(null)}
        onConfirm={performRoleChange}
        loading={busy}
        title={roleTarget?.role === "owner" ? "تعيين كمسؤولة" : "ترقية إلى مالكة"}
        confirmLabel={roleTarget?.role === "owner" ? "تعيين" : "ترقية"}
        description={
          roleTarget ? (
            <p>
              {roleTarget.role === "owner"
                ? "ستفقدين هذه الصلاحيات: الإغلاق السنوي، إدارة المسؤولات، وإعدادات الصندوق. الحساب يبقى معتمداً."
                : "ستحصل على كامل صلاحيات المالكة، بما فيها إغلاق السنة وإدارة الحسابات. تأكدي من الثقة الكاملة."}{" "}
              <span className="font-bold text-ink">{roleTarget.full_name}</span>.
            </p>
          ) : null
        }
      />

      <Sheet
        open={Boolean(resetCode)}
        onClose={() => setResetCode(null)}
        title="رمز إعادة تعيين الرمز السري"
        subtitle="سلّميه لصاحبة الحساب بشكل آمن."
        footer={
          <Button fullWidth onClick={() => setResetCode(null)}>
            تم
          </Button>
        }
      >
        {resetCode ? (
          <div className="space-y-4">
            <div className="rounded-3xl border border-gold/30 bg-gold-soft/60 p-5 text-center">
              <p className="text-[11.5px] font-bold text-[#846432]">{resetCode.full_name}</p>
              <p className="mt-2 select-all font-mono text-[34px] font-extrabold tracking-[0.25em] text-[#5f4720]" dir="ltr">
                {resetCode.code}
              </p>
              <Button size="sm" variant="outline" className="mt-2" onClick={() => void copyCode()}>
                <Copy size={14} aria-hidden />
                نسخ الرمز
              </Button>
            </div>
            <div className="space-y-1.5 text-[11.5px] leading-6 text-muted">
              <p>• صالح حتى {formatDateTime(resetCode.expires_at)}.</p>
              <p>• يُستخدم مرة واحدة في شاشة «نسيتِ الرمز السري».</p>
              <p>• لا تشاركيه مع أي شخص آخر، ولا تحفظيه في محادثة دائمة.</p>
            </div>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}

function ActionRow({
  icon,
  title,
  description,
  onClick,
  danger = false,
  disabled = false,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex min-h-14 w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-start transition disabled:opacity-50 ${
        danger
          ? "border-danger/20 bg-danger-soft/30 hover:border-danger/35"
          : "border-ink/8 bg-white hover:border-forest/25 hover:bg-canvas"
      }`}
    >
      <span
        className={`grid size-9 shrink-0 place-items-center rounded-xl ${
          danger ? "bg-white text-danger" : "bg-sage-soft text-forest"
        }`}
        aria-hidden
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-[12.5px] font-extrabold ${danger ? "text-[#a53d3d]" : "text-ink"}`}>
          {title}
        </span>
        <span className="mt-0.5 block text-[10.5px] leading-5 text-muted">{description}</span>
      </span>
    </button>
  );
}

function actionTitle(action: AdminAction): string {
  switch (action) {
    case "approve":
      return "اعتماد الحساب";
    case "reject":
      return "رفض طلب الحساب";
    case "disable":
      return "إيقاف الحساب";
    default:
      return "استعادة الحساب";
  }
}

function actionLabel(action: AdminAction): string {
  switch (action) {
    case "approve":
      return "اعتماد";
    case "reject":
      return "رفض";
    case "disable":
      return "إيقاف";
    default:
      return "استعادة";
  }
}

function actionDescription(action: AdminAction): string {
  switch (action) {
    case "approve":
      return "سيتم السماح لهذا الحساب بالدخول إلى الصندوق:";
    case "reject":
      return "لن يتمكن هذا الحساب من الدخول إلى الصندوق:";
    case "disable":
      return "سيتم منع هذا الحساب من الدخول فوراً، مع بقاء سجله:";
    default:
      return "سيتم إعادة تفعيل دخول هذا الحساب:";
  }
}

function actionMessage(action: AdminAction): string {
  switch (action) {
    case "approve":
      return "تم اعتماد الحساب.";
    case "reject":
      return "تم رفض طلب الحساب.";
    case "disable":
      return "تم إيقاف الحساب.";
    default:
      return "تمت استعادة الحساب.";
  }
}
