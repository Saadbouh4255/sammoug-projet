export type AdminRole = "owner" | "admin";
export type AccountStatus = "pending" | "approved" | "disabled" | "rejected";

export interface Profile {
  id: string;
  full_name: string;
  phone: string;
  role: AdminRole;
  status: AccountStatus;
  /** Linked fund member record (admins who are also members), if any. */
  member_id?: string | null;
}

export interface AdminAccount extends Profile {
  created_at: string;
  updated_at: string;
}

export interface FundSettings {
  id: number;
  community_name: string;
  currency: "MRU";
  active_financial_year: number;
  opening_balance_minor: number;
  updated_at: string;
}

export interface MonthlyStats {
  eligible_count: number;
  paid_count: number;
  unpaid_count: number;
  contributions_minor: number;
  expenses_minor: number;
  expense_count: number;
  participation_percent: number;
}

export interface RecentTransaction {
  kind: "contribution" | "expense";
  id: string;
  title: string;
  amount_minor: number;
  date: string;
  created_at: string;
  actor: string | null;
  month: number;
}

export interface DashboardData {
  community_name: string;
  currency: "MRU";
  active_financial_year: number;
  month: number;
  opening_balance_minor: number;
  total_contributions_minor: number;
  advance_contributions_minor?: number;
  total_expenses_minor: number;
  available_balance_minor: number;
  active_members_count: number;
  monthly: MonthlyStats;
  recent: RecentTransaction[];
}

export interface MemberOverview {
  id: string;
  full_name: string;
  phone: string | null;
  notes: string | null;
  joined_at: string;
  is_active: boolean;
  paid_minor: number;
  payment_count: number;
  is_eligible: boolean;
}

export interface Member {
  id: string;
  full_name: string;
  phone: string | null;
  joined_at: string;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MemberBasic {
  id: string;
  full_name: string;
  phone: string | null;
  joined_at: string;
  is_active: boolean;
}

export interface ContributionRecord {
  id: string;
  member_id: string;
  amount_minor: number;
  contribution_month: number;
  financial_year: number;
  payment_date: string;
  notes: string | null;
  created_by: string;
  created_at: string;
  member: { full_name: string } | null;
  creator: { full_name: string } | null;
}

export interface ExpenseRecord {
  id: string;
  title: string;
  amount_minor: number;
  expense_date: string;
  financial_year: number;
  notes: string | null;
  created_by: string;
  created_at: string;
  creator: { full_name: string } | null;
}

export interface CloseYearResult {
  closed_year: number;
  new_year: number;
  total_contributions_minor: number;
  total_expenses_minor: number;
  closing_balance_minor: number;
  advance_contributions_minor?: number;
  cash_balance_minor?: number;
  carried_balance_minor: number;
  opening_balance_minor: number;
}

export interface PinResetCode {
  ok: boolean;
  code: string;
  expires_at: string;
  full_name: string;
  message: string;
}
