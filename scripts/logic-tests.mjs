/**
 * Pure-logic regression tests for the money/date/phone helpers.
 * The TypeScript sources are bundled on the fly with esbuild, then imported.
 *
 *   npm run test:logic
 */
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const outdir = await mkdtemp(path.join(tmpdir(), "sandouq-logic-"));

await build({
  entryPoints: [
    "src/lib/format.ts",
    "src/lib/phone.ts",
    "src/lib/ids.ts",
    "src/lib/contributors.ts",
    "src/lib/search.ts",
    "src/lib/annualReport.ts",
  ],
  outdir,
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  logLevel: "silent",
});

const format = await import(pathToFileURL(path.join(outdir, "format.js")).href);
const phone = await import(pathToFileURL(path.join(outdir, "phone.js")).href);
const ids = await import(pathToFileURL(path.join(outdir, "ids.js")).href);
const contributors = await import(
  pathToFileURL(path.join(outdir, "contributors.js")).href
);
const search = await import(pathToFileURL(path.join(outdir, "search.js")).href);
const annualReport = await import(
  pathToFileURL(path.join(outdir, "annualReport.js")).href
);

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    console.error(`  ✗ ${name}`);
    throw error;
  }
}

console.log("format helpers");
check("parses a plain amount into minor units", () => {
  assert.equal(format.parseAmountToMinor("1500"), 150_000);
});
check("parses Arabic-Indic and Persian digits", () => {
  assert.equal(format.parseAmountToMinor("١٥٠٠"), 150_000);
  assert.equal(format.parseAmountToMinor("۱۵۰۰"), 150_000);
});
check("accepts separators and decimals", () => {
  assert.equal(format.parseAmountToMinor("1,250.5"), 125_050);
  assert.equal(format.parseAmountToMinor("1٬250٫50"), 125_050);
});
check("rejects invalid, zero, negative, and over-precise amounts", () => {
  assert.equal(format.parseAmountToMinor(""), null);
  assert.equal(format.parseAmountToMinor("0"), null);
  assert.equal(format.parseAmountToMinor("-5"), null);
  assert.equal(format.parseAmountToMinor("12.345"), null);
  assert.equal(format.parseAmountToMinor("abc"), null);
  assert.equal(format.parseAmountToMinor("9999999999999"), null);
});
check("formats money with the MRU suffix", () => {
  assert.equal(format.formatMoney(150_000), "1,500 أوقية");
  assert.equal(format.formatMoney(-150_000), "1,500 أوقية");
  assert.equal(format.formatMoney(0, { currency: false }), "0");
  assert.equal(format.formatMoney(125_050, { signed: true }), "+1,250.5 أوقية");
});
check("round-trips minor units to input text", () => {
  assert.equal(format.minorToInput(150_000), "1500");
  assert.equal(format.minorToInput(125_050), "1250.50");
});
check("month names are clamped to the valid range", () => {
  assert.equal(format.monthName(1), "يناير");
  assert.equal(format.monthName(12), "ديسمبر");
  assert.equal(format.monthName(0), "يناير");
  assert.equal(format.monthName(13), "ديسمبر");
});
check("month ranges respect leap years", () => {
  assert.deepEqual(format.monthRange(2026, 2), { start: "2026-02-01", end: "2026-02-28" });
  assert.deepEqual(format.monthRange(2024, 2), { start: "2024-02-01", end: "2024-02-29" });
  assert.deepEqual(format.monthRange(2026, 12), { start: "2026-12-01", end: "2026-12-31" });
});
check("formats dates without timezone drift", () => {
  assert.equal(format.formatDate("2026-01-05"), "5 يناير 2026");
  assert.equal(format.formatDate("2026-01-05", false), "5 يناير");
  assert.equal(format.formatDate(""), "—");
  assert.equal(format.formatDate("not-a-date"), "—");
});
check("extracts first names and initials for avatars", () => {
  assert.equal(format.firstName("فاطمة بنت أحمد"), "فاطمة");
  assert.equal(format.initials("فاطمة بنت أحمد"), "فب");
  assert.equal(format.initials("مريم"), "م");
  assert.equal(format.initials("   "), "؟");
});

console.log("phone helpers");
check("normalizes spaces, dashes, and country prefixes", () => {
  assert.equal(phone.normalizePhone("+222 44-00-00-00"), "22244000000");
  assert.equal(phone.normalizePhone("0044 7700 900123"), "447700900123");
  assert.equal(phone.normalizePhone("٤٤٠٠٠٠٠٠"), "44000000");
});
check("validates phone length bounds", () => {
  assert.equal(phone.isPhoneValid("44000000"), true);
  assert.equal(phone.isPhoneValid("1234567"), false);
  assert.equal(phone.isPhoneValid("1234567890123456"), false);
});
check("formats phone numbers in readable pairs", () => {
  assert.equal(phone.formatPhone("44000000"), "44 00 00 00");
  assert.equal(phone.formatPhone(""), "");
});
check("masks all but the last three digits", () => {
  assert.equal(phone.maskPhone("44000000"), "••••• 000");
});

console.log("id helpers");
check("creates RFC 4122 v4 request ids", () => {
  const id = ids.newRequestId();
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(ids.newRequestId(), id);
});
check("keeps payment dates inside the active financial year", () => {
  const date = ids.defaultPaymentDate(new Date().getFullYear());
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(ids.defaultPaymentDate(1999), "1999-01-01");
});

console.log("monthly contributor export helpers");
const contributorRecords = [
  {
    member_id: "member-b",
    amount_minor: 150_000,
    member: { full_name: "مريم بنت سالم" },
  },
  {
    member_id: "member-a",
    amount_minor: 100_000,
    member: { full_name: "فاطمة بنت أحمد" },
  },
  {
    member_id: "member-b",
    amount_minor: 50_000,
    member: { full_name: "مريم بنت سالم" },
  },
];
const contributorSummary = contributors.summarizeMonthContributors(contributorRecords);

check("groups multiple payments into one contributor row", () => {
  assert.equal(contributorSummary.contributorsCount, 2);
  assert.equal(contributorSummary.rows.length, 2);
  const maryam = contributorSummary.rows.find((row) => row.memberId === "member-b");
  assert.equal(maryam.amountMinor, 200_000);
  assert.equal(maryam.paymentCount, 2);
});
check("totals the full amount collected for the month", () => {
  assert.equal(contributorSummary.totalMinor, 300_000);
});
check("sorts contributors by full name", () => {
  assert.equal(contributorSummary.rows[0].fullName, "فاطمة بنت أحمد");
  assert.equal(contributorSummary.rows[1].fullName, "مريم بنت سالم");
});
check("builds a stable PDF filename for the selected month", () => {
  assert.equal(contributors.contributorsPdfFilename(2026, 1), "CaisseSammouga-contributors-2026-01.pdf");
});

console.log("member search helpers");
check("matches a full Arabic name", () => {
  assert.equal(search.matchesMemberSearch("فاطمة بنت أحمد", "فاطمة بنت أحمد", "22000001"), true);
});
check("matches a partial Arabic name", () => {
  assert.equal(search.matchesMemberSearch("فاطمة", "فاطمة بنت أحمد", null), true);
  assert.equal(search.matchesMemberSearch("بنت أحم", "فاطمة بنت أحمد", null), true);
});
check("unifies Arabic hamza and taa marbuta forms", () => {
  assert.equal(search.matchesMemberSearch("احمد", "أحمد بن سالم", null), true);
  assert.equal(search.matchesMemberSearch("فاطمه", "فاطمة بنت أحمد", null), true);
  assert.equal(search.matchesMemberSearch("موسي", "موسى ولد احمد", null), true);
});
check("matches French names case-insensitively", () => {
  assert.equal(search.matchesMemberSearch("reneE dupont", "Renée Dupont", null), true);
  assert.equal(search.matchesMemberSearch("DUPONT", "Renée Dupont", null), true);
});
check("matches French names accent-insensitively", () => {
  assert.equal(search.matchesMemberSearch("renee", "Renée Dupont", null), true);
  assert.equal(search.matchesMemberSearch("beatrice", "Béatrice Martin", null), true);
});
check("matches name words in any order", () => {
  assert.equal(search.matchesMemberSearch("dupont renee", "Renée Dupont", null), true);
});
check("matches partial phone digits, including Arabic-Indic digits", () => {
  assert.equal(search.matchesMemberSearch("2200", "فاطمة بنت أحمد", "22000001"), true);
  assert.equal(search.matchesMemberSearch("٢٢٠٠٠", "فاطمة بنت أحمد", "22000001"), true);
});
check("an alphabetic query never matches everyone via an empty phone substring", () => {
  assert.equal(search.matchesMemberSearch("zzz", "فاطمة بنت أحمد", "22000001"), false);
  assert.equal(search.matchesMemberSearch("zzz", "فاطمة بنت أحمد", null), false);
});
check("empty query matches everyone", () => {
  assert.equal(search.matchesMemberSearch("  ", "فاطمة بنت أحمد", null), true);
});

console.log("annual financial report helpers");
const annualMembers = [
  { id: "a1", full_name: "فاطمة بنت أحمد", phone: null, joined_at: "2026-01-01", is_active: true },
  { id: "a2", full_name: "مريم بنت سالم", phone: null, joined_at: "2026-01-01", is_active: true },
  { id: "a3", full_name: "سلمى بنت عمر", phone: null, joined_at: "2026-01-01", is_active: true },
  { id: "a4", full_name: "زينب مؤرشفة", phone: null, joined_at: "2025-01-01", is_active: false },
];
const annualContributions = [
  { id: "c1", member_id: "a1", amount_minor: 200000, contribution_month: 1, financial_year: 2026, payment_date: "2026-01-10", notes: null, created_by: "o", created_at: "", member: null, creator: null },
  { id: "c2", member_id: "a1", amount_minor: 100000, contribution_month: 3, financial_year: 2026, payment_date: "2026-03-10", notes: null, created_by: "o", created_at: "", member: null, creator: null },
  { id: "c3", member_id: "a2", amount_minor: 50000, contribution_month: 2, financial_year: 2026, payment_date: "2026-02-10", notes: null, created_by: "o", created_at: "", member: null, creator: null },
  { id: "c4", member_id: "a4", amount_minor: 70000, contribution_month: 1, financial_year: 2026, payment_date: "2026-01-20", notes: null, created_by: "o", created_at: "", member: null, creator: null },
  { id: "c5", member_id: null, amount_minor: 30000, contribution_month: 1, financial_year: 2026, payment_date: "2026-01-05", notes: null, created_by: "o", created_at: "", member: null, creator: null },
];
const annualExpenses = [
  { id: "e2", title: "إيجار", amount_minor: 500000, expense_date: "2026-02-01", financial_year: 2026, notes: null, created_by: "o", created_at: "", creator: null },
  { id: "e1", title: "مواد غذائية", amount_minor: 250000, expense_date: "2026-01-15", financial_year: 2026, notes: "سوق", created_by: "o", created_at: "", creator: null },
];
const annual = annualReport.buildAnnualFinancialSummary({
  members: annualMembers,
  contributions: annualContributions,
  expenses: annualExpenses,
  openingBalanceMinor: 100000,
});

check("annual member rows group multiple payments and include zero rows", () => {
  const fatma = annual.memberRows.find((r) => r.memberId === "a1");
  assert.equal(fatma.amountMinor, 300000);
  assert.equal(fatma.paymentCount, 2);
  const salma = annual.memberRows.find((r) => r.memberId === "a3");
  assert.equal(salma.amountMinor, 0);
});
check("inactive member with contributions is listed, historical deleted-member row is separate and last", () => {
  const archived = annual.memberRows.find((r) => r.memberId === "a4");
  assert.equal(archived.amountMinor, 70000);
  const last = annual.memberRows[annual.memberRows.length - 1];
  assert.equal(last.isHistorical, true);
  assert.equal(last.memberId, null);
  assert.equal(last.amountMinor, 30000);
  assert.equal(annual.historicalMinor, 30000);
});
check("listed rows sum exactly to the annual contribution total (no double counting)", () => {
  assert.equal(annual.totalContributionsMinor, 450000);
  assert.equal(
    annual.memberRows.reduce((s, r) => s + r.amountMinor, 0),
    annual.totalContributionsMinor,
  );
});
check("balance = opening + contributions - expenses, expenses never deducted from contributions", () => {
  assert.equal(annual.totalExpensesMinor, 750000);
  assert.equal(annual.availableBalanceMinor, 100000 + 450000 - 750000);
});
check("member and contributor counts are accurate", () => {
  assert.equal(annual.activeMembersCount, 3);
  assert.equal(annual.contributorsCount, 3);
  assert.equal(annual.activeContributorsCount, 2);
  assert.equal(annual.nonContributorsCount, 1);
});
check("expense rows are date-sorted with title and notes", () => {
  assert.equal(annual.expenseRows[0].id, "e1");
  assert.equal(annual.expenseRows[0].description, "مواد غذائية — سوق");
  assert.equal(annual.expenseRows[1].description, "إيجار");
});
check("advance contributions are a subset of the global total, never added twice", () => {
  const advanceRows = [
    { id: "adv1", member_id: "a1", amount_minor: 100000, contribution_month: 1, financial_year: 2027, payment_date: "2026-12-01", notes: null, created_by: "o", created_at: "", member: null, creator: null },
    { id: "adv2", member_id: "a1", amount_minor: 50000, contribution_month: 2, financial_year: 2027, payment_date: "2026-12-01", notes: null, created_by: "o", created_at: "", member: null, creator: null },
  ];
  const withAdvance = annualReport.buildAnnualFinancialSummary({
    members: annualMembers,
    // Global list already contains the advance rows.
    contributions: [...annualContributions, ...advanceRows],
    advanceContributions: advanceRows,
    expenses: annualExpenses,
    openingBalanceMinor: 100000,
  });
  assert.equal(withAdvance.totalContributionsMinor, 600000);
  assert.equal(withAdvance.advanceContributionsMinor, 150000);
  assert.equal(withAdvance.availableBalanceMinor, 100000 + 600000 - 750000);
  assert.equal(
    withAdvance.memberRows.reduce((s, r) => s + r.amountMinor, 0),
    600000,
  );
  const fatma = withAdvance.memberRows.find((r) => r.memberId === "a1");
  assert.equal(fatma.amountMinor, 450000);
});
check("monthly summary labels deleted-member history and keeps the total consistent", () => {
  const monthly = contributors.summarizeMonthContributors([
    { member_id: null, amount_minor: 40000, member: null },
    { member_id: "a1", amount_minor: 60000, member: { full_name: "فاطمة بنت أحمد" } },
  ]);
  assert.equal(monthly.totalMinor, 100000);
  assert.equal(monthly.rows.length, 2);
  assert.equal(monthly.rows[monthly.rows.length - 1].fullName, "مساهمات سابقة لأعضاء محذوفين");
});

console.log(`\n${passed} logic checks passed.`);
