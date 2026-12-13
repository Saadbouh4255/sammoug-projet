import { toLatinDigits } from "@/lib/phone";

/**
 * Accent/case-insensitive search normalization for Arabic and French names.
 * - Latin accents are stripped (Renée -> renee)
 * - Arabic hamza/taa forms are unified (أحمد/احمد, فاطمة/فاطمه, موسى/موسي)
 * - Arabic diacritics and tatweel are removed
 */
export function normalizeSearchText(value: string): string {
  return value
    .replace(/[إأآ]/g, "ا")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u064b-\u065f\u0670\u0640]/g, "")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/['’`]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Matches a member by name (partial, full, any word order, case- and
 * accent-insensitive) or by phone digits (partial). A purely alphabetic
 * query has no digits, so it can never match everyone via an empty phone
 * substring.
 */
export function matchesMemberSearch(
  query: string,
  fullName: string,
  phone: string | null | undefined,
): boolean {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return true;

  const name = normalizeSearchText(fullName);
  const nameMatches = normalizedQuery
    .split(" ")
    .filter(Boolean)
    .every((token) => name.includes(token));

  const digits = toLatinDigits(query).replace(/\D/g, "");
  const phoneMatches = digits.length > 0 && (phone ?? "").includes(digits);

  return nameMatches || phoneMatches;
}
