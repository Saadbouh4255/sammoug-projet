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
    // Deleted members keep their records with member_id = null; group them
    // so the monthly total stays consistent and is labelled as historical.
    const key = record.member_id ?? "__historical__";
    const existing = byMember.get(key);
    if (existing) {
      existing.amountMinor += record.amount_minor;
      existing.paymentCount += 1;
      continue;
    }
    byMember.set(key, {
      memberId: record.member_id,
      fullName: record.member_id
        ? record.member?.full_name?.trim() || "مشتركة"
        : "مساهمات سابقة لأعضاء محذوفين",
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
