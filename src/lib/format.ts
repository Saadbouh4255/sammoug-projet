export const MONTHS = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
] as const;

const numberFormatter = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

export function formatMoney(minor: number, options?: { currency?: boolean; signed?: boolean }): string {
  const withCurrency = options?.currency ?? true;
  const safe = Number.isFinite(minor) ? minor : 0;
  const value = numberFormatter.format(Math.abs(safe) / 100);
  let prefix = "";
  if (options?.signed && safe !== 0) prefix = safe > 0 ? "+" : "−";
  const suffix = withCurrency ? " أوقية" : "";
  return `${prefix}${value}${suffix}`;
}

export function formatMoneyMru(minor: number): string {
  return `${numberFormatter.format(Math.abs(minor) / 100)} MRU`;
}

export function parseAmountToMinor(input: string): number | null {
  if (typeof input !== "string") return null;
  const normalized = input
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٬,\s]/g, "")
    .replace(/٫/g, ".")
    .replace(/،/g, "");

  if (!normalized) return null;
  if (!/^\d+(\.\d{0,2})?$/.test(normalized)) return null;

  const [whole, fraction = ""] = normalized.split(".");
  if (whole.length > 12) return null;
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(minor) || minor <= 0 || minor > 100_000_000_000) return null;
  return minor;
}

export function minorToInput(minor: number): string {
  const whole = Math.floor(minor / 100);
  const fraction = minor % 100;
  if (fraction === 0) return String(whole);
  return `${whole}.${String(fraction).padStart(2, "0")}`;
}

export function monthName(month: number): string {
  return MONTHS[Math.max(0, Math.min(11, month - 1))] ?? "";
}

export function monthLabel(month: number, year?: number): string {
  return year ? `${monthName(month)} ${year}` : monthName(month);
}

function parseDateOnly(value: string): Date {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1, 12, 0, 0);
}

export function formatDate(value: string | null | undefined, withYear = true): string {
  if (!value) return "—";
  const date = parseDateOnly(value);
  if (Number.isNaN(date.getTime())) return "—";
  const day = date.getDate();
  const month = MONTHS[date.getMonth()];
  return withYear ? `${day} ${month} ${date.getFullYear()}` : `${day} ${month}`;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const time = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  const day = date.getDate();
  return `${day} ${MONTHS[date.getMonth()]} ${date.getFullYear()} • ${time}`;
}

export function todayISO(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function currentMonth(): number {
  return new Date().getMonth() + 1;
}

export function monthRange(year: number, month: number): { start: string; end: string } {
  const start = new Date(year, month - 1, 1, 12);
  const end = new Date(year, month, 0, 12);
  const toIso = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return { start: toIso(start), end: toIso(end) };
}

export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

export function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "؟";
  if (parts.length === 1) return parts[0].slice(0, 1);
  return `${parts[0].slice(0, 1)}${parts[1].slice(0, 1)}`;
}

export function yearLabel(year: number): string {
  return `السنة المالية ${year}`;
}
