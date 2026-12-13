const STORAGE_KEY = "caisse-sammouga-remembered-phone";

/** Only the login identifier is stored. The PIN is never persisted anywhere. */
export function getRememberedPhone(): string | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value && /^\d{8,15}$/.test(value) ? value : null;
  } catch {
    return null;
  }
}

export function rememberPhone(phone: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, phone);
  } catch {
    // Storage may be disabled; login still works.
  }
}

export function forgetPhone(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore.
  }
}
