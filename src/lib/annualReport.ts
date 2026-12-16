import type { ContributionRecord, ExpenseRecord, MemberBasic } from "@/types";

// No parentheses: jsPDF's bidi engine drops parenthesised segments in cells.
export const HISTORICAL_MEMBER_LABEL = "مساهمات سابقة لأعضاء محذوفين";

export interface AnnualMemberRow {
  /** Null only for the grouped historical row of deleted members. */
  memberId: string | null;
  fullName: string;
  amountMinor: number;
  paymentCount: number;
  isHistorical: boolean;
}

export interface AnnualExpenseRow {
  id: string;
  date: string;
  description: string;
  amountMinor: number;
}

export interface AnnualFinancialSummary {
  openingBalanceMinor: number;
  totalContributionsMinor: number;
  /** Contributions allocated to the following year, already received as cash. */
  advanceContributionsMinor: number;
  totalExpensesMinor: number;
  availableBalanceMinor: number;
  activeMembersCount: number;
  contributorsCount: number;
  activeContributorsCount: number;
  nonContributorsCount: number;
  memberRows: AnnualMemberRow[];
  expenseRows: AnnualExpenseRow[];
  historicalMinor: number;
}

/**
 * Aggregates one financial year from raw records. Every record is counted
 * exactly once: contributions are grouped by member_id (null/unknown ids go
 * to a single historical row so the listed sum always equals the annual
 * total), expenses are summed independently and never deducted from the
 * contribution total. Balance = opening + contributions - expenses.
 */
export function buildAnnualFinancialSummary(input: {
  members: MemberBasic[];
  contributions: ContributionRecord[];
      /**
     * Informational subset of `contributions` allocated to the next year.
     * Already included in totalContributionsMinor — never added again.
     */
  advanceContributions?: ContributionRecord[];
  expenses: ExpenseRecord[];
  openingBalanceMinor: number;
}): AnnualFinancialSummary {
  const memberById = new Map<string, MemberBasic>();
  for (const member of input.members) memberById.set(member.id, member);

  const rowsByKey = new Map<string, AnnualMemberRow>();
  const keyFor = (memberId: string | null) => memberId ?? "__historical__";

  // Every active member appears, even with zero contributions.
  for (const member of input.members) {
    if (!member.is_active) continue;
    rowsByKey.set(member.id, {
      memberId: member.id,
      fullName: member.full_name,
      amountMinor: 0,
      paymentCount: 0,
      isHistorical: false,
    });
  }

  let totalContributionsMinor = 0;
  let historicalMinor = 0;
  const contributorIds = new Set<string>();
  const activeContributorIds = new Set<string>();

  for (const record of input.contributions) {
    totalContributionsMinor += record.amount_minor;
    const memberId = record.member_id ?? null;
    const known = memberId ? memberById.get(memberId) : undefined;
    const key = known ? memberId! : keyFor(null);

    let row = rowsByKey.get(key);
    if (!row) {
      row = known
        ? {
            memberId: known.id,
            fullName: known.full_name,
            amountMinor: 0,
            paymentCount: 0,
            isHistorical: false,
          }
        : {
            memberId: null,
            fullName: HISTORICAL_MEMBER_LABEL,
            amountMinor: 0,
            paymentCount: 0,
            isHistorical: true,
          };
      rowsByKey.set(key, row);
    }
    row.amountMinor += record.amount_minor;
    row.paymentCount += 1;

    if (known) {
      contributorIds.add(known.id);
      if (known.is_active) activeContributorIds.add(known.id);
    } else {
      historicalMinor += record.amount_minor;
    }
  }

  const memberRows = [...rowsByKey.values()].sort((a, b) => {
    if (a.isHistorical !== b.isHistorical) return a.isHistorical ? 1 : -1;
    if (b.amountMinor !== a.amountMinor) return b.amountMinor - a.amountMinor;
    return a.fullName.localeCompare(b.fullName, "ar");
  });

  const expenseRows: AnnualExpenseRow[] = [...input.expenses]
    .sort((a, b) => a.expense_date.localeCompare(b.expense_date))
    .map((expense) => ({
      id: expense.id,
      date: expense.expense_date,
      description: [expense.title, expense.notes?.trim()]
        .filter(Boolean)
        .join(" — "),
      amountMinor: expense.amount_minor,
    }));
  const totalExpensesMinor = expenseRows.reduce(
    (sum, row) => sum + row.amountMinor,
    0,
  );

  const activeMembersCount = input.members.filter((m) => m.is_active).length;

  const advanceContributionsMinor = (input.advanceContributions ?? []).reduce(
    (sum, record) => sum + record.amount_minor,
    0,
  );

  return {
    openingBalanceMinor: input.openingBalanceMinor,
    totalContributionsMinor,
    advanceContributionsMinor,
    totalExpensesMinor,
    // Actual cash: opening + ALL stored contributions (the advance subset is
  // already inside totalContributionsMinor and must not be added again)
  // - ALL stored expenses.
    availableBalanceMinor:
      input.openingBalanceMinor + totalContributionsMinor - totalExpensesMinor,
    activeMembersCount,
    contributorsCount: contributorIds.size,
    activeContributorsCount: activeContributorIds.size,
    nonContributorsCount: Math.max(
      activeMembersCount - activeContributorIds.size,
      0,
    ),
    memberRows,
    expenseRows,
    historicalMinor,
  };
}
