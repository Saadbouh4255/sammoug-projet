const ARABIC_INDIC = /[\u0660-\u0669]/g;
const EXTENDED_ARABIC_INDIC = /[\u06F0-\u06F9]/g;

export function toLatinDigits(value: string): string {
  return value
    .replace(ARABIC_INDIC, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(EXTENDED_ARABIC_INDIC, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

/** Normalize a phone number to digits only, removing international prefixes. */
export function normalizePhone(input: unknown): string | null {
  if (typeof input !== "string") return null;
  let digits = toLatinDigits(input).replace(/[^\d]/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (!/^\d{8,15}$/.test(digits)) return null;
  return digits;
}

export type PinProblem =
  | "pin_format"
  | "pin_repeated"
  | "pin_sequential"
  | null;

export function validateNewPin(input: unknown): PinProblem {
  const pin = typeof input === "string" ? toLatinDigits(input) : "";
  if (!/^\d{4}$/.test(pin)) return "pin_format";
  if (/^(\d)\1{3}$/.test(pin)) return "pin_repeated";
  const sequences = new Set([
    "0123", "1234", "2345", "3456", "4567", "5678", "6789",
    "9876", "8765", "7654", "6543", "5432", "4321", "3210",
  ]);
  if (sequences.has(pin)) return "pin_sequential";
  return null;
}

export function pinProblemMessage(problem: PinProblem): string {
  switch (problem) {
    case "pin_format":
      return "الرمز السري يجب أن يتكون من 4 أرقام بالضبط.";
    case "pin_repeated":
      return "الرمز السري ضعيف جداً. اختاري أربعة أرقام غير متكررة.";
    case "pin_sequential":
      return "الرمز السري ضعيف جداً. تجنبي الأرقام المتسلسلة.";
    default:
      return "";
  }
}

export function cleanText(input: unknown, min: number, max: number): string | null {
  if (typeof input !== "string") return null;
  const value = input.trim().replace(/\s+/g, " ");
  if (value.length < min || value.length > max) return null;
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;
  return value;
}
