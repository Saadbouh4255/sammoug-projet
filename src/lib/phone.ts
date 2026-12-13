export function toLatinDigits(value: string): string {
  return value
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

export function normalizePhone(value: string): string {
  let digits = toLatinDigits(value).replace(/[^\d]/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  return digits;
}

export function isPhoneValid(value: string): boolean {
  return /^\d{8,15}$/.test(normalizePhone(value));
}

export function formatPhone(value: string): string {
  const digits = normalizePhone(value);
  if (!digits) return "";
  return digits.replace(/(\d{2})(?=\d)/g, "$1 ").trim();
}

export function maskPhone(value: string): string {
  const digits = normalizePhone(value);
  if (digits.length < 5) return digits;
  return `${"•".repeat(Math.max(0, digits.length - 3))} ${digits.slice(-3)}`;
}
