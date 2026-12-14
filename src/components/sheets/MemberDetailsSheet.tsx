import { useMemo } from "react";
import {
  Archive,
  ArchiveRestore,
  CalendarDays,
  Pencil,
  Phone,
  Plus,
  UserRound,
} from "lucide-react";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingBlock } from "@/components/ui/Spinner";
import { useQuery } from "@/hooks/useQuery";
import { listMemberContributions } from "@/services/api";
import { formatDate, formatMoney, monthName } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import type { ContributionRecord, MemberOverview } from "@/types";

interface MemberDetailsSheetProps {
  open: boolean;
  onClose: () => void;
  member: MemberOverview | null;
  year: number;
  month: number;
  onEdit: (member: MemberOverview) => void;
  onAddContribution: (member: MemberOverview) => void;
  onEditContribution: (record: ContributionRecord) => void;
  onToggleActive: (member: MemberOverview) => void;
}

export function MemberDetailsSheet({
  open,
  onClose,
  member,
  year,
  month,
  onEdit,
  onAddContribution,
  onEditContribution,
  onToggleActive,
}: MemberDetailsSheetProps) {
  return (
    <Sheet
      open={open && Boolean(member)}
      onClose={onClose}
      title="ملف المشتركة"
      size="tall"
      footer={
        member ? (
          <div className="space-y-2">
            <Button fullWidth onClick={() => onAddContribution(member)}>
              <Plus size={17} aria-hidden />
              إضافة مساهمة
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => onEdit(member)}>
                <Pencil size={15} aria-hidden />
                تعديل البيانات
              </Button>
              <Button
                variant="outline"
                onClick={() => onToggleActive(member)}
                className={member.is_active ? "text-danger" : "text-success"}
              >
                {member.is_active ? <Archive size={15} aria-hidden /> : <ArchiveRestore size={15} aria-hidden />}
                {member.is_active ? "أرشفة" : "استعادة"}
              </Button>
            </div>
          </div>
        ) : null
      }
    >
      {member ? (
        <DetailsContent
          member={member}
          year={year}
          month={month}
          onEditContribution={onEditContribution}
        />
      ) : null}
    </Sheet>
  );
}

function DetailsContent({
  member,
  year,
  month,
  onEditContribution,
}: {
  member: MemberOverview;
  year: number;
  month: number;
  onEditContribution: (record: ContributionRecord) => void;
}) {
  const query = useQuery(
    () => listMemberContributions(member.id, year),
    `member-history:${member.id}:${year}`,
  );

  const yearSummary = useMemo(() => {
    const rows = query.data ?? [];
    return rows.reduce(
      (acc, row) => ({
        total: acc.total + row.amount_minor,
        count: acc.count + 1,
      }),
      { total: 0, count: 0 },
    );
  }, [query.data]);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 rounded-2xl bg-sage-soft/50 p-3.5">
        <Avatar name={member.full_name} size="lg" muted={!member.is_active} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[16px] font-extrabold text-ink">{member.full_name}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {member.is_active ? (
              <Badge tone="success" dot>
                نشطة
              </Badge>
            ) : (
              <Badge tone="muted" dot>
                مؤرشفة
              </Badge>
            )}
            {member.paid_minor > 0 ? (
              <Badge tone="gold">ساهمت في {monthName(month)}</Badge>
            ) : member.is_eligible ? (
              <Badge tone="danger">لم تساهم في {monthName(month)}</Badge>
            ) : (
              <Badge tone="muted">غير مؤهلة في {monthName(month)}</Badge>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="card-surface rounded-2xl p-3.5">
          <p className="text-[11px] font-bold text-muted">مساهمة {monthName(month)}</p>
          <p className="amount mt-1 text-[16px] font-extrabold text-forest">
            {formatMoney(member.paid_minor)}
          </p>
          <p className="mt-0.5 text-[10.5px] text-muted">
            {member.payment_count > 0 ? `${member.payment_count} دفعة` : "لا توجد دفعات"}
          </p>
        </div>
        <div className="card-surface rounded-2xl p-3.5">
          <p className="text-[11px] font-bold text-muted">إجمالي {year}</p>
          <p className="amount mt-1 text-[16px] font-extrabold text-ink">
            {formatMoney(yearSummary.total)}
          </p>
          <p className="mt-0.5 text-[10.5px] text-muted">{yearSummary.count} مساهمة هذا العام</p>
        </div>
      </div>

      <dl className="card-surface space-y-2.5 rounded-2xl p-4 text-[13px]">
        <div className="flex items-center gap-2.5">
          <CalendarDays size={16} className="text-muted" aria-hidden />
          <dt className="text-muted">تاريخ الانضمام</dt>
          <dd className="ms-auto font-bold text-ink">{formatDate(member.joined_at)}</dd>
        </div>
        <div className="flex items-center gap-2.5">
          <Phone size={16} className="text-muted" aria-hidden />
          <dt className="text-muted">الهاتف</dt>
          <dd className="ms-auto font-bold text-ink" dir="ltr">
            {member.phone ? (
              <a href={`tel:${member.phone}`} className="hover:text-forest">
                {formatPhone(member.phone)}
              </a>
            ) : (
              "—"
            )}
          </dd>
        </div>
        <div className="flex items-center gap-2.5">
          <UserRound size={16} className="text-muted" aria-hidden />
          <dt className="text-muted">الحالة في {monthName(month)}</dt>
          <dd className="ms-auto font-bold text-ink">
            {member.is_eligible ? "مؤهلة" : "غير مؤهلة"}
          </dd>
        </div>
      </dl>

      {member.notes ? (
        <div className="rounded-2xl border border-ink/8 bg-canvas px-4 py-3">
          <p className="text-[11px] font-bold text-muted">ملاحظات</p>
          <p className="mt-1 whitespace-pre-line text-[12.5px] leading-6 text-ink">{member.notes}</p>
        </div>
      ) : null}

      <section className="space-y-2.5">
        <h4 className="text-[14px] font-extrabold text-ink">سجل المساهمات في {year}</h4>
        {query.loading ? (
          <LoadingBlock rows={2} />
        ) : query.error ? (
          <ErrorState message={query.error} onRetry={query.reload} />
        ) : (query.data ?? []).length === 0 ? (
          <EmptyState
            title="لا توجد مساهمات هذا العام"
            description="سجّلي أول مساهمة لهذه المشتركة من الزر أدناه."
            icon={<Plus size={23} />}
          />
        ) : (
          <ul className="space-y-2">
            {(query.data ?? []).map((row) => (
              <li
                key={row.id}
                className="flex items-center gap-3 rounded-2xl border border-ink/7 bg-white px-3.5 py-2.5"
              >
                <span className="grid min-w-10 place-items-center rounded-lg bg-sage-soft px-2 py-1.5 text-[11px] font-extrabold text-forest">
                  {monthName(row.contribution_month)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-bold text-ink">{formatDate(row.payment_date)}</p>
                  <p className="truncate text-[10.5px] text-muted">
                    {row.notes || `سجّلتها ${row.creator?.full_name ?? "—"}`}
                  </p>
                </div>
                <span className="amount shrink-0 text-[13px] font-extrabold text-[#2f6f4b]">
                  + {formatMoney(row.amount_minor)}
                </span>
                <button
                  type="button"
                  onClick={() => onEditContribution(row)}
                  className="grid size-9 shrink-0 place-items-center rounded-lg bg-sage-soft text-forest transition hover:bg-sage-soft/70 active:scale-95"
                  title="تعديل المساهمة"
                  aria-label={`تعديل مساهمة ${monthName(row.contribution_month)} بمبلغ ${formatMoney(row.amount_minor)}`}
                >
                  <Pencil size={15} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
