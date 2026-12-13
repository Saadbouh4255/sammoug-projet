const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? "";
const rawKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? "";

export const env = {
  supabaseUrl: rawUrl.replace(/\/$/, ""),
  supabaseAnonKey: rawKey,
  appVersion: (import.meta.env.VITE_APP_VERSION as string | undefined) || "1.0.0",
};

const looksPlaceholder =
  env.supabaseUrl.includes("your-project") ||
  env.supabaseAnonKey.includes("your-public");

export const hasSupabaseConfig =
  !looksPlaceholder &&
  /^https?:\/\/.+/i.test(env.supabaseUrl) &&
  env.supabaseAnonKey.length > 20;
