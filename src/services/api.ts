import { supabase } from "@/lib/supabase";
import { toAppError, AppError } from "@/lib/errors";
import { currentMonth, monthRange } from "@/lib/format";
import type {
  AdminAccount,
  CloseYearResult,
  ContributionRecord,
  DashboardData,
  ExpenseRecord,
  FundSettings,
  Member,
  MemberBasic,
  MemberOverview,
  PinResetCode,
} from "@/types";
import { callEdge } from "@/lib/edge";

function client() {
  if (!supabase) {
    throw new AppError(
      "missing_supabase_config",
      "لم يتم إعداد اتصال Supabase بعد. راجعي ملف README.",
      500,
    );
  }
  return supabase;
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await client().rpc(name, args);
  if (error) throw toAppError(error);
  return data as T;
}

// ---------------------------------------------------------------------------
// Settings & aggregates
// ---------------------------------------------------------------------------
export async function getSettings(): Promise<FundSettings> {
  const { data, error } = await client()
    .from("fund_settings")
    .select("id, community_name, currency, active_financial_year, opening_balance_minor, updated_at")
    .eq("id", 1)
    .single();
  if (error) throw toAppError(error);
  return data as FundSettings;
}

export async function getDashboard(year: number, month: number): Promise<DashboardData> {
  return rpc<DashboardData>("dashboard_data", { p_year: year, p_month: month });
}

export async function getMembersOverview(year: number, month: number): Promise<MemberOverview[]> {
  const data = await rpc<MemberOverview[] | null>("members_overview", {
    p_year: year,
    p_month: month,
  });
  return data ?? [];
}

export async function updateCommunityName(name: string): Promise<void> {
  await rpc("update_community_name", { p_name: name });
}

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------
export async function listMembersBasic(): Promise<MemberBasic[]> {
  const { data, error } = await client()
    .from("members")
    .select("id, full_name, phone, joined_at, is_active")
    .order("is_active", { ascending: false })
    .order("full_name", { ascending: true });
  if (error) throw toAppError(error);
  return (data ?? []) as MemberBasic[];
}

export interface MemberInput {
  full_name: string;
  phone: string | null;
  joined_at: string;
  notes: string | null;
}

export async function createMember(input: MemberInput): Promise<Member> {
  const { data, error } = await client()
    .from("members")
    .insert(input)
    .select("id, full_name, phone, joined_at, notes, is_active, created_at, updated_at")
    .single();
  if (error) throw toAppError(error);
  return data as Member;
}

export async function updateMember(
  id: string,
  input: Partial<MemberInput> & { is_active?: boolean },
): Promise<Member> {
  const { data, error } = await client()
    .from("members")
    .update(input)
    .eq("id", id)
    .select("id, full_name, phone, joined_at, notes, is_active, created_at, updated_at")
    .single();
  if (error) throw toAppError(error);
  return data as Member;
}

export async function deleteMember(id: string): Promise<Member> {
  // SECURITY DEFINER RPC: any approved admin may delete; the backend
  // protects only the original owner and preserves contribution records
  // (contributions.member_id is set to null by the FK ON DELETE SET NULL).
  return rpc<Member>("delete_member", { p_member_id: id });
}

// ---------------------------------------------------------------------------
// Contributions
// ---------------------------------------------------------------------------
const CONTRIBUTION_SELECT =
  "id, member_id, amount_minor, contribution_month, financial_year, payment_date, notes, created_by, created_at, member:members(full_name), creator:profiles!contributions_created_by_fkey(full_name)";

export async function listContributions(
  year: number,
  month: number,
): Promise<ContributionRecord[]> {
  const { data, error } = await client()
    .from("contributions")
    .select(CONTRIBUTION_SELECT)
    .eq("financial_year", year)
    .eq("contribution_month", month)
    .order("payment_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw toAppError(error);
  return (data ?? []) as unknown as ContributionRecord[];
}

export async function listMemberContributions(
  memberId: string,
  year: number,
): Promise<ContributionRecord[]> {
  const { data, error } = await client()
    .from("contributions")
    .select(CONTRIBUTION_SELECT)
    .eq("financial_year", year)
    .eq("member_id", memberId)
    .order("payment_date", { ascending: false })
    .limit(200);
  if (error) throw toAppError(error);
  return (data ?? []) as unknown as ContributionRecord[];
}

export interface ContributionInput {
  member_id: string;
  amount_minor: number;
  month: number;
  /** Allocated financial year: active year or the following (advance) year. */
  financial_year?: number;
  payment_date: string;
  notes: string | null;
  client_request_id: string;
}

export async function createContribution(input: ContributionInput): Promise<string> {
  if (input.financial_year != null) {
    return rpc<string>("create_contribution", {
      p_member_id: input.member_id,
      p_amount_minor: input.amount_minor,
      p_month: input.month,
      p_payment_date: input.payment_date,
      p_notes: input.notes,
      p_client_request_id: input.client_request_id,
      p_financial_year: input.financial_year,
    });
  }
  return rpc<string>("create_contribution", {
    p_member_id: input.member_id,
    p_amount_minor: input.amount_minor,
    p_month: input.month,
    p_payment_date: input.payment_date,
    p_notes: input.notes,
    p_client_request_id: input.client_request_id,
  });
}

export async function updateContribution(input: {
  id: string;
  amount_minor: number;
  month: number;
  financial_year?: number;
  payment_date: string;
  notes: string | null;
}): Promise<void> {
  await rpc("update_contribution", {
    p_id: input.id,
    p_amount_minor: input.amount_minor,
    p_month: input.month,
    p_payment_date: input.payment_date,
    p_notes: input.notes,
    p_financial_year: input.financial_year ?? null,
  });
}

export async function deleteContribution(id: string): Promise<void> {
  await rpc("delete_contribution", { p_id: id });
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------
const EXPENSE_SELECT =
  "id, title, amount_minor, expense_date, financial_year, notes, created_by, created_at, creator:profiles!expenses_created_by_fkey(full_name)";

export async function listExpenses(year: number, month: number): Promise<ExpenseRecord[]> {
  const { start, end } = monthRange(year, month);
  const { data, error } = await client()
    .from("expenses")
    .select(EXPENSE_SELECT)
    .eq("financial_year", year)
    .gte("expense_date", start)
    .lte("expense_date", end)
    .order("expense_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw toAppError(error);
  return (data ?? []) as unknown as ExpenseRecord[];
}

export interface ExpenseInput {
  title: string;
  amount_minor: number;
  expense_date: string;
  notes: string | null;
  client_request_id: string;
}

export async function createExpense(input: ExpenseInput): Promise<string> {
  return rpc<string>("create_expense", {
    p_title: input.title,
    p_amount_minor: input.amount_minor,
    p_expense_date: input.expense_date,
    p_notes: input.notes,
    p_client_request_id: input.client_request_id,
  });
}

export async function updateExpense(input: {
  id: string;
  title: string;
  amount_minor: number;
  expense_date: string;
  notes: string | null;
}): Promise<void> {
  await rpc("update_expense", {
    p_id: input.id,
    p_title: input.title,
    p_amount_minor: input.amount_minor,
    p_expense_date: input.expense_date,
    p_notes: input.notes,
  });
}

export async function deleteExpense(id: string): Promise<void> {
  await rpc("delete_expense", { p_id: id });
}

// ---------------------------------------------------------------------------
// Administrators (owner only; RLS + RPC enforce it)
// ---------------------------------------------------------------------------
export async function listAdmins(): Promise<AdminAccount[]> {
  const { data, error } = await client()
    .from("profiles")
    .select("id, full_name, phone, role, status, created_at, updated_at")
    .order("status", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw toAppError(error);
  return (data ?? []) as AdminAccount[];
}

export type AdminAction = "approve" | "reject" | "disable" | "restore";

export async function manageAdmin(userId: string, action: AdminAction): Promise<void> {
  await rpc("manage_admin", { p_user_id: userId, p_action: action });
}

export async function setAdminRole(userId: string, role: "owner" | "admin"): Promise<void> {
  await rpc("set_admin_role", { p_user_id: userId, p_role: role });
}

export async function requestPinReset(userId: string): Promise<PinResetCode> {
  return callEdge<PinResetCode>("auth-start-reset", { user_id: userId });
}

// ---------------------------------------------------------------------------
// Annual closing & backup
// ---------------------------------------------------------------------------
export async function closeFinancialYear(
  carryBalance: boolean,
  handlingNote: string | null,
): Promise<CloseYearResult> {
  return rpc<CloseYearResult>("close_financial_year", {
    p_carry_balance: carryBalance,
    p_handling_note: handlingNote,
  });
}

export interface AnnualBackup {
  generated_at: string;
  community_name: string;
  financial_year: number;
  opening_balance_minor: number;
  total_contributions_minor: number;
  total_expenses_minor: number;
  available_balance_minor: number;
  members: Array<Record<string, unknown>>;
  contributions: Array<Record<string, unknown>>;
  expenses: Array<Record<string, unknown>>;
}

export async function buildAnnualBackup(
  settings: FundSettings,
  dashboard: DashboardData,
): Promise<AnnualBackup> {
  const sb = client();
  const [members, contributions, expenses] = await Promise.all([
    sb
      .from("members")
      .select("id, full_name, phone, joined_at, notes, is_active, created_at, updated_at")
      .order("full_name"),
    sb
      .from("contributions")
      .select(
        "id, member_id, amount_minor, contribution_month, financial_year, payment_date, notes, created_at, member:members(full_name), creator:profiles!contributions_created_by_fkey(full_name)",
      )
      .eq("financial_year", settings.active_financial_year)
      .order("payment_date"),
    sb
      .from("expenses")
      .select(
        "id, title, amount_minor, expense_date, financial_year, notes, created_at, creator:profiles!expenses_created_by_fkey(full_name)",
      )
      .eq("financial_year", settings.active_financial_year)
      .order("expense_date"),
  ]);

  if (members.error) throw toAppError(members.error);
  if (contributions.error) throw toAppError(contributions.error);
  if (expenses.error) throw toAppError(expenses.error);

  return {
    generated_at: new Date().toISOString(),
    community_name: settings.community_name,
    financial_year: settings.active_financial_year,
    opening_balance_minor: dashboard.opening_balance_minor,
    total_contributions_minor: dashboard.total_contributions_minor,
    total_expenses_minor: dashboard.total_expenses_minor,
    available_balance_minor: dashboard.available_balance_minor,
    members: (members.data ?? []) as Array<Record<string, unknown>>,
    contributions: (contributions.data ?? []) as Array<Record<string, unknown>>,
    expenses: (expenses.data ?? []) as Array<Record<string, unknown>>,
  };
}

export async function getAnnualSnapshot(settings: FundSettings): Promise<DashboardData> {
  return getDashboard(settings.active_financial_year, currentMonth());
}

// ---------------------------------------------------------------------------
// Comprehensive annual financial report data (whole active year, unfiltered
// by the selected month; fetched fresh on export, approved admins only)
// ---------------------------------------------------------------------------
export interface AnnualFinancialData {
  settings: FundSettings;
  members: MemberBasic[];
  contributions: ContributionRecord[];
  /** Contributions allocated to year + 1, already received as cash. */
  advanceContributions: ContributionRecord[];
  expenses: ExpenseRecord[];
}

export async function getAnnualFinancialData(year: number): Promise<AnnualFinancialData> {
  const sb = client();
  const [settingsRes, membersRes, contributionsRes, advanceRes, expensesRes] = await Promise.all([
    sb
      .from("fund_settings")
      .select("id, community_name, currency, active_financial_year, opening_balance_minor, updated_at")
      .eq("id", 1)
      .single(),
    sb
      .from("members")
      .select("id, full_name, phone, joined_at, is_active")
      .order("full_name", { ascending: true }),
    sb
      .from("contributions")
      .select(CONTRIBUTION_SELECT)
      .eq("financial_year", year)
      .order("payment_date", { ascending: true })
      .limit(10000),
    sb
      .from("contributions")
      .select(CONTRIBUTION_SELECT)
      .eq("financial_year", year + 1)
      .order("payment_date", { ascending: true })
      .limit(10000),
    sb
      .from("expenses")
      .select(EXPENSE_SELECT)
      .eq("financial_year", year)
      .order("expense_date", { ascending: true })
      .limit(10000),
  ]);

  if (settingsRes.error) throw toAppError(settingsRes.error);
  if (membersRes.error) throw toAppError(membersRes.error);
  if (contributionsRes.error) throw toAppError(contributionsRes.error);
  if (advanceRes.error) throw toAppError(advanceRes.error);
  if (expensesRes.error) throw toAppError(expensesRes.error);

  return {
    settings: settingsRes.data as FundSettings,
    members: (membersRes.data ?? []) as MemberBasic[],
    contributions: (contributionsRes.data ?? []) as unknown as ContributionRecord[],
    advanceContributions: (advanceRes.data ?? []) as unknown as ContributionRecord[],
    expenses: (expensesRes.data ?? []) as unknown as ExpenseRecord[],
  };
}
