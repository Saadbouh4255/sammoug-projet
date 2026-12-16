import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  CalendarClock,
  CircleDollarSign,
  Coins,
  Plus,
  ReceiptText,
  UserRoundPlus,
  Users,
} from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { MonthSelector } from "@/components/ui/MonthSelector";
import { MetricTile } from "@/components/ui/MetricTile";
import { TransactionRow } from "@/components/ui/TransactionRow";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Badge } from "@/components/ui/Badge";
import { LoadingBlock } from "@/components/ui/Spinner";
import { ContributionSheet } from "@/components/sheets/ContributionSheet";
import { ExpenseSheet } from "@/components/sheets/ExpenseSheet";
import { MemberFormSheet } from "@/components/sheets/MemberFormSheet";
import { useAuth } from "@/contexts/AuthContext";
import { useApp } from "@/contexts/AppContext";
import { useQuery } from "@/hooks/useQuery";
import { getDashboard, listMembersBasic } from "@/services/api";
import { firstName, formatDate, formatMoney, monthName } from "@/lib/format";

type SheetKind = "contribution" | "expense" | "member" | null;

export function DashboardPage() {
  const { profile } = useAuth();
  const { year, selectedMonth, setSelectedMonth, settingsLoading } = useApp();
  const navigate = useNavigate();
  const [sheet, setSheet] = useState<SheetKind>(null);

  const query = useQuery(
    () => getDashboard(year, selectedMonth),
    `dashboard:${year}:${selectedMonth}`,
  );
  const membersQuery = useQuery(() => listMembersBasic(), `members-basic:${year}`);

  const data = query.data;
  const isOwner = profile?.role === "owner";
  const endOfYear = new Date().getMonth() + 1 === 12 || selectedMonth === 12;

  if (settingsLoading && !data) {
    return (
      <div className="space-y-4">
        <div className="skeleton h-8 w-2/3 rounded-full" />
        <div className="skeleton h-44 rounded-[2rem]" />
        <LoadingBlock rows={3} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={`مرحباً، ${profile ? firstName(profile.full_name) : "بكِ"}`}
        subtitle="نظرة سريعة على صندوقكم اليوم."
        action={
          <span className="grid size-11 place-items-center rounded-2xl bg-white text-forest shadow-soft">
            <Coins size={20} aria-hidden />
          </span>
        }
      />

      <MonthSelector year={year} month={selectedMonth} onChange={setSelectedMonth} />

      {query.error && !data ? (
        <ErrorState message={query.error} onRetry={query.reload} />
      ) : !data ? (
        <LoadingBlock rows={4} />
      ) : (
        <>
          <section className="relative overflow-hidden rounded-[2rem] bg-forest p-5 text-white shadow-float">
            <div className="absolute inset-0 paper-pattern opacity-25" aria-hidden />
            <div className="absolute -end-12 -top-16 size-48 rounded-full bg-[#3c6a51] blur-2xl" aria-hidden />
            <div className="absolute -bottom-16 start-8 size-40 rounded-full bg-[#1a3a2a] blur-2xl" aria-hidden />
            <div className="relative">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold text-white/60">الرصيد المتاح في الصندوق</p>
                  <p className="amount mt-1.5 break-words text-[clamp(1.7rem,8vw,2.2rem)] font-extrabold leading-[1.25] tracking-tight">
                    {formatMoney(data.available_balance_minor)}
                  </p>
                </div>
                <Badge tone="gold" className="shrink-0 bg-white/10 text-gold">
                  {year}
                </Badge>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/12 pt-3.5">
                <div>
                  <p className="text-[10px] font-semibold text-white/50">رصيد افتتاحي</p>
                  <p className="amount mt-0.5 text-[11.5px] font-bold text-white/90">
                    {formatMoney(data.opening_balance_minor, { currency: false })}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold text-white/50">المساهمات</p>
                  <p className="amount mt-0.5 text-[11.5px] font-bold text-[#d9e8dd]">
                    + {formatMoney(data.total_contributions_minor, { currency: false })}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold text-white/50">المصروفات</p>
                  <p className="amount mt-0.5 text-[11.5px] font-bold text-[#f0d3c9]">
                    − {formatMoney(data.total_expenses_minor, { currency: false })}
                  </p>
                </div>
              </div>
              {(data.advance_contributions_minor ?? 0) > 0 ? (
                <p className="amount mt-2 text-[10.5px] font-semibold text-white/60">
                  منها مقدمًا للسنة القادمة {year + 1}: +
                  {formatMoney(data.advance_contributions_minor ?? 0, { currency: false })}
                </p>
              ) : null}
            </div>
          </section>

          <section className="card-surface rounded-3xl p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[14.5px] font-extrabold text-ink">
                  مشاركة {monthName(selectedMonth)}
                </h2>
                <p className="mt-0.5 text-[11.5px] text-muted">
                  {data.monthly.paid_count} من {data.monthly.eligible_count} مشتركة مؤهلة
                </p>
              </div>
              <span className="amount text-[20px] font-extrabold text-forest">
                {data.monthly.participation_percent}%
              </span>
            </div>
            <div
              className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-sage-soft"
              role="progressbar"
              aria-valuenow={data.monthly.participation_percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="نسبة المشاركة الشهرية"
            >
              <div
                className="h-full rounded-full bg-gradient-to-l from-forest to-sage transition-all duration-500"
                style={{ width: `${Math.min(100, data.monthly.participation_percent)}%` }}
              />
            </div>

            <div className="mt-3.5 grid grid-cols-3 divide-x divide-ink/10 text-center rtl:divide-x-reverse">
              <div className="px-1">
                <p className="text-[10px] font-bold text-muted">مساهمات الشهر</p>
                <p className="amount mt-0.5 text-[12.5px] font-extrabold text-[#2f6f4b]">
                  {formatMoney(data.monthly.contributions_minor, { currency: false })}
                </p>
              </div>
              <div className="px-1">
                <p className="text-[10px] font-bold text-muted">مصروفات الشهر</p>
                <p className="amount mt-0.5 text-[12.5px] font-extrabold text-[#a53d3d]">
                  {formatMoney(data.monthly.expenses_minor, { currency: false })}
                </p>
              </div>
              <div className="px-1">
                <p className="text-[10px] font-bold text-muted">غير مسددات</p>
                <p className="amount mt-0.5 text-[12.5px] font-extrabold text-ink">
                  {data.monthly.unpaid_count}
                </p>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-2 gap-2.5">
            <MetricTile
              label="المشتركات النشطات"
              value={data.active_members_count}
              hint="مؤهلات للمساهمة"
              tone="success"
              icon={<Users size={15} />}
            />
            <MetricTile
              label="إجمالي مصروفات السنة"
              value={formatMoney(data.total_expenses_minor, { currency: false })}
              hint={`${data.monthly.expense_count} مصروف في ${monthName(selectedMonth)}`}
              tone="danger"
              icon={<ReceiptText size={15} />}
            />
          </div>

          <section aria-label="إجراءات سريعة" className="grid grid-cols-3 gap-2.5">
            <QuickAction
              label="تسجيل مساهمة"
              hint="للمشتركة"
              icon={<CircleDollarSign size={20} />}
              tone="green"
              onClick={() => setSheet("contribution")}
            />
            <QuickAction
              label="إضافة مصروف"
              hint="من الصندوق"
              icon={<ReceiptText size={20} />}
              tone="gold"
              onClick={() => setSheet("expense")}
            />
            <QuickAction
              label="إضافة مشتركة"
              hint="عضوة جديدة"
              icon={<UserRoundPlus size={20} />}
              tone="sage"
              onClick={() => setSheet("member")}
            />
          </section>

          {isOwner && endOfYear ? (
            <section className="rounded-3xl border border-gold/35 bg-gold-soft/55 p-4">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-[#846432]">
                  <CalendarClock size={19} aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-[13.5px] font-extrabold text-[#5f4720]">نهاية السنة المالية</h2>
                  <p className="mt-0.5 text-[11.5px] leading-6 text-[#7a5d2b]">
                    راجعي الأرصدة وأنشئي نسخة احتياطية قبل إغلاق سنة {year}.
                  </p>
                  <Link
                    to="/settings"
                    className="mt-2.5 inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-white px-3 text-[11.5px] font-extrabold text-[#6f5424] shadow-sm transition hover:bg-[#fdfaf4]"
                  >
                    فتح إعدادات الإغلاق
                    <ArrowLeft size={14} aria-hidden />
                  </Link>
                </div>
              </div>
            </section>
          ) : null}

          <section className="card-surface rounded-3xl p-3.5">
            <div className="flex items-center justify-between gap-2 px-1 pb-1.5">
              <h2 className="text-[14.5px] font-extrabold text-ink">آخر الحركات</h2>
              <span className="text-[10.5px] text-muted">أحدث 8 حركات</span>
            </div>
            {data.recent.length === 0 ? (
              <EmptyState
                title="لا توجد حركات بعد"
                description="سجّلي أول مساهمة أو مصروف ليظهر السجل هنا."
                icon={<Plus size={23} />}
                className="border-0 bg-transparent py-7"
              />
            ) : (
              <div className="divide-y divide-ink/6">
                {data.recent.map((item) => (
                  <TransactionRow
                    key={`${item.kind}-${item.id}`}
                    kind={item.kind}
                    title={item.title}
                    subtitle={`${formatDate(item.date)} • ${item.actor ?? "—"}`}
                    amountMinor={item.amount_minor}
                    trailing={item.kind === "contribution" ? monthName(item.month) : undefined}
                    onClick={() =>
                      navigate(item.kind === "contribution" ? "/contributions" : "/expenses")
                    }
                  />
                ))}
              </div>
            )}
          </section>

          <ContributionSheet
            open={sheet === "contribution"}
            onClose={() => setSheet(null)}
            onSaved={() => {
              query.reload();
              membersQuery.reload();
            }}
            year={year}
            month={selectedMonth}
            members={membersQuery.data ?? []}
            membersLoading={membersQuery.loading}
          />

          <ExpenseSheet
            open={sheet === "expense"}
            onClose={() => setSheet(null)}
            onSaved={() => query.reload()}
            year={year}
            availableMinor={data.available_balance_minor}
          />

          <MemberFormSheet
            open={sheet === "member"}
            onClose={() => setSheet(null)}
            onSaved={() => {
              query.reload();
              membersQuery.reload();
            }}
          />
        </>
      )}
    </div>
  );
}

function QuickAction({
  label,
  hint,
  icon,
  tone,
  onClick,
}: {
  label: string;
  hint: string;
  icon: React.ReactNode;
  tone: "green" | "gold" | "sage";
  onClick: () => void;
}) {
  const tones = {
    green: "bg-forest text-gold",
    gold: "bg-gold-soft text-[#846432]",
    sage: "bg-sage-soft text-forest",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className="card-surface flex min-h-[94px] flex-col items-center justify-center gap-1.5 rounded-2xl px-2 py-3 text-center transition active:scale-[0.985]"
    >
      <span className={`grid size-9 place-items-center rounded-xl ${tones[tone]}`} aria-hidden>
        {icon}
      </span>
      <span className="text-[11.5px] font-extrabold leading-4 text-ink">{label}</span>
      <span className="text-[9.5px] font-semibold text-muted">{hint}</span>
    </button>
  );
}
