const encoder = new TextEncoder();
const ITERATIONS = 210_000;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a[i] ^ b[i];
  return difference === 0;
}

async function derive(
  pin: string,
  salt: Uint8Array,
  pepper: string,
  iterations: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(`${pin}:${pepper}`),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    256,
  );
  return new Uint8Array(bits);
}

export interface PinHash {
  pin_hash: string;
  pin_salt: string;
}

/**
 * Derive a slow PBKDF2 hash of the 4-digit PIN with a random salt and a
 * server-side pepper. Format: v1$<iterations>$<saltB64>$<hashB64>.
 */
export async function hashPin(pin: string, pepper: string): Promise<PinHash> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(pin, salt, pepper, ITERATIONS);
  return {
    pin_salt: toBase64(salt),
    pin_hash: `v1$${ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`,
  };
}

export async function verifyPin(
  pin: string,
  stored: string,
  pepper: string,
): Promise<boolean> {
  try {
    const parts = stored.split("$");
    if (parts.length !== 4 || parts[0] !== "v1") return false;
    const iterations = Number(parts[1]);
    if (!Number.isInteger(iterations) || iterations < 100_000) return false;
    const salt = fromBase64(parts[2]);
    const expected = fromBase64(parts[3]);
    const actual = await derive(pin, salt, pepper, iterations);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

let dummyHash: string | null = null;

/** Run the same work for unknown accounts so response timing does not leak existence. */
export async function verifyDummy(pin: string, pepper: string): Promise<void> {
  if (!dummyHash) {
    const salt = new Uint8Array(16).fill(7);
    dummyHash = `v1$${ITERATIONS}$${toBase64(salt)}$${toBase64(new Uint8Array(32).fill(9))}`;
  }
  await verifyPin(pin, dummyHash, pepper);
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function hashResetCode(code: string, pepper: string): Promise<string> {
  return sha256Hex(`reset:${code}:${pepper}`);
}

export function safeEqualStrings(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

/** 6-digit reset code without modulo bias. */
export function generateResetCode(): string {
  const limit = Math.floor(0xffffffff / 1_000_000) * 1_000_000;
  const buffer = new Uint32Array(1);
  let value = 0;
  do {
    crypto.getRandomValues(buffer);
    value = buffer[0];
  } while (value >= limit);
  return String(value % 1_000_000).padStart(6, "0");
}

export async function secretMatches(provided: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([sha256Hex(provided), sha256Hex(expected)]);
  return safeEqualStrings(a, b);
}
