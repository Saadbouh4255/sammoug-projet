import type { ContributionRecord } from "@/types";

export interface ContributorRow {
  memberId: string;
  fullName: string;
  amountMinor: number;
  paymentCount: number;
}

export interface MonthContributorsSummary {
  rows: ContributorRow[];
  contributorsCount: number;
  totalMinor: number;
}

/**
 * Groups the month's contribution records by member.
 * A member who paid more than once appears once with the sum of her payments,
 * so the export represents people rather than individual transactions.
 */
export function summarizeMonthContributors(
  records: ContributionRecord[],
): MonthContributorsSummary {
  const byMember = new Map<string, ContributorRow>();

  for (const record of records) {
    const existing = byMember.get(record.member_id);
    if (existing) {
      existing.amountMinor += record.amount_minor;
      existing.paymentCount += 1;
      continue;
    }
    byMember.set(record.member_id, {
      memberId: record.member_id,
      fullName: record.member?.full_name?.trim() || "مشتركة",
      amountMinor: record.amount_minor,
      paymentCount: 1,
    });
  }

  const rows = [...byMember.values()].sort((a, b) =>
    a.fullName.localeCompare(b.fullName, "ar"),
  );

  return {
    rows,
    contributorsCount: rows.length,
    totalMinor: rows.reduce((sum, row) => sum + row.amountMinor, 0),
  };
}

export function contributorsPdfFilename(year: number, month: number): string {
  return `CaisseSammouga-contributors-${year}-${String(month).padStart(2, "0")}.pdf`;
}
