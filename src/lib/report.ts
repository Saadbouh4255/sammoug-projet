import { formatDateTime, formatMoney, monthName, yearLabel } from "./format";
import type { CsvCell } from "./download";
import type { DashboardData, FundSettings } from "@/types";

export type ReportKind = "monthly" | "annual";

interface ReportInput {
  settings: FundSettings;
  dashboard: DashboardData;
  kind: ReportKind;
}

function stamp(): string {
  return formatDateTime(new Date().toISOString());
}

export function buildReportText({ settings, dashboard, kind }: ReportInput): string {
  const { monthly } = dashboard;
  const year = settings.active_financial_year;
  const lines: string[] = [
    `تقرير ${settings.community_name}`,
    kind === "monthly" ? `التقرير الشهري — ${monthName(dashboard.month)} ${year}` : `التقرير السنوي — ${yearLabel(year)}`,
    "────────────────────",
    `الرصيد الافتتاحي: ${formatMoney(dashboard.opening_balance_minor)}`,
    `إجمالي المساهمات للسنة: ${formatMoney(dashboard.total_contributions_minor)}`,
    `إجمالي المصروفات للسنة: ${formatMoney(dashboard.total_expenses_minor)}`,
    `الرصيد المتاح: ${formatMoney(dashboard.available_balance_minor)}`,
  ];

  if (kind === "monthly") {
    lines.push(
      "────────────────────",
      `مساهمات ${monthName(dashboard.month)}: ${formatMoney(monthly.contributions_minor)}`,
      `مصروفات ${monthName(dashboard.month)}: ${formatMoney(monthly.expenses_minor)} (${monthly.expense_count} مصروف)`,
      `المشتركات المؤهلات: ${monthly.eligible_count}`,
      `المساهمات المسددة: ${monthly.paid_count}`,
      `غير المسددات: ${monthly.unpaid_count}`,
      `نسبة المشاركة: ${monthly.participation_percent}%`,
    );
  } else {
    lines.push(`المشتركات النشطات: ${dashboard.active_members_count}`);
  }

  lines.push(
    "────────────────────",
    "تقرير إجمالي لا يتضمن أسماء أو أرقام هواتف.",
    `تاريخ الإنشاء: ${stamp()}`,
  );

  return lines.join("\n");
}

export function buildReportCsv({ settings, dashboard, kind }: ReportInput): CsvCell[][] {
  const { monthly } = dashboard;
  const year = settings.active_financial_year;
  const rows: CsvCell[][] = [
    ["البند", "القيمة", "العملة"],
    ["الصندوق", settings.community_name, ""],
    ["نوع التقرير", kind === "monthly" ? "شهري" : "سنوي", ""],
    ["السنة المالية", year, ""],
    ["الشهر", kind === "monthly" ? monthName(dashboard.month) : "السنة كاملة", ""],
    ["الرصيد الافتتاحي", (dashboard.opening_balance_minor / 100).toFixed(2), "MRU"],
    ["إجمالي المساهمات", (dashboard.total_contributions_minor / 100).toFixed(2), "MRU"],
    ["إجمالي المصروفات", (dashboard.total_expenses_minor / 100).toFixed(2), "MRU"],
    ["الرصيد المتاح", (dashboard.available_balance_minor / 100).toFixed(2), "MRU"],
  ];

  if (kind === "monthly") {
    rows.push(
      ["مساهمات الشهر", (monthly.contributions_minor / 100).toFixed(2), "MRU"],
      ["مصروفات الشهر", (monthly.expenses_minor / 100).toFixed(2), "MRU"],
      ["عدد المصروفات في الشهر", monthly.expense_count, ""],
      ["المشتركات المؤهلات", monthly.eligible_count, ""],
      ["المساهمات المسددة", monthly.paid_count, ""],
      ["غير المسددات", monthly.unpaid_count, ""],
      ["نسبة المشاركة", monthly.participation_percent, "%"],
    );
  } else {
    rows.push(["المشتركات النشطات", dashboard.active_members_count, ""]);
  }

  rows.push(["تاريخ الإنشاء", stamp(), ""]);
  return rows;
}

export function reportFilename(settings: FundSettings, dashboard: DashboardData, kind: ReportKind): string {
  const year = settings.active_financial_year;
  return kind === "monthly"
    ? `CaisseSammouga-report-${year}-${String(dashboard.month).padStart(2, "0")}.csv`
    : `CaisseSammouga-report-${year}-annual.csv`;
}
