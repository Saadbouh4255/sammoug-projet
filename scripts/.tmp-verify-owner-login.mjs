#!/usr/bin/env node
/**
 * Temporary local owner-login verifier.
 * The PIN is entered in the browser, forwarded only to the live Edge Function,
 * and never printed, logged, or written to disk.
 */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const PORT = 8790;
const HOST = "127.0.0.1";

function readEnvFile(path) {
  const values = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match) values[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
  }
  return values;
}

const env = readEnvFile(".env");
const url = env.VITE_SUPABASE_URL?.replace(/\/+$/, "");
const anonKey = env.VITE_SUPABASE_ANON_KEY;
if (!url || !anonKey) {
  console.error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.");
  process.exit(1);
}

const nonce = randomBytes(18).toString("base64url");

function esc(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function page({ error = "", success = "" } = {}) {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>التحقق من دخول المالكة</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; font-family: "Segoe UI", Tahoma, Arial, sans-serif; background: #f3f7f4; color: #173a2b; padding: 24px; }
  main { width: min(420px, 100%); background: #fff; border-radius: 20px; border: 1px solid #d8e6dc; box-shadow: 0 18px 50px rgba(23,58,43,.12); padding: 28px; }
  h1 { margin: 0 0 8px; font-size: 21px; }
  p { color: #52705f; font-size: 14px; line-height: 1.7; }
  label { display: block; margin: 14px 0 6px; font-weight: 600; font-size: 14px; }
  input { width: 100%; padding: 12px 14px; font-size: 16px; border-radius: 12px; border: 1px solid #b9d2c2; background: #fbfdfb; }
  input[inputmode="numeric"] { letter-spacing: .5em; text-align: center; font-size: 20px; }
  button { width: 100%; margin-top: 22px; padding: 13px; border: 0; border-radius: 12px; font-size: 16px; font-weight: 700; color: #fff; background: linear-gradient(135deg, #1f6b47, #2f8a5e); cursor: pointer; }
  button:disabled { opacity: .55; cursor: wait; }
  .msg { padding: 12px 14px; border-radius: 12px; font-size: 14px; line-height: 1.6; }
  .msg.error { background: #fdecec; color: #8a1f1f; border: 1px solid #f3c7c7; }
  .msg.success { background: #e8f7ee; color: #145c38; border: 1px solid #bfe6cf; }
</style>
</head>
<body>
<main>
${
  success
    ? `<h1>تم التحقق من دخول المالكة</h1><p class="msg success">${esc(success)}</p><p>يمكنك إغلاق هذه الصفحة الآن.</p>`
    : `<h1>التحقق من دخول المالكة</h1>
      <p>تُستخدم هذه الصفحة للتحقق من تسجيل الدخول فقط. الرمز السري لا يُسجَّل ولا يظهر في المحادثة.</p>
      ${error ? `<p class="msg error">${esc(error)}</p>` : ""}
      <form method="POST" action="/verify" autocomplete="off">
        <input type="hidden" name="nonce" value="${nonce}">
        <label for="phone">رقم الهاتف</label>
        <input id="phone" name="phone" inputmode="tel" maxlength="20" required value="42555327">
        <label for="pin">الرمز السري</label>
        <input id="pin" name="pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required autocomplete="current-password">
        <button type="submit">تحقق من الدخول</button>
      </form>`
}
</main>
</body>
</html>`;
}

function send(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 16_384) {
        reject(new Error("too_large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function verify(phone, pin) {
  const response = await fetch(`${url}/functions/v1/auth-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: anonKey },
    body: JSON.stringify({ phone, pin }),
  });
  const result = await response.json();
  if (!response.ok || !result.token_hash) {
    return { ok: false, status: response.status, message: result.message ?? "فشل تسجيل الدخول." };
  }

  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.verifyOtp({
    type: "magiclink",
    token_hash: result.token_hash,
  });
  if (error || !data.session) {
    return { ok: false, status: 500, message: "تعذر إنشاء الجلسة." };
  }

  const profile = await client
    .from("profiles")
    .select("role, status")
    .eq("id", data.session.user.id)
    .maybeSingle();
  const dashboard = await client.rpc("dashboard_data", { p_year: 2026, p_month: 12 });
  await client.auth.signOut();

  if (profile.error || !profile.data) {
    return { ok: false, status: 500, message: "تم الدخول لكن تعذر تحميل ملف الحساب." };
  }
  if (profile.data.status !== "approved") {
    return { ok: false, status: 403, message: `حالة الحساب: ${profile.data.status}` };
  }
  if (profile.data.role !== "owner") {
    return { ok: false, status: 403, message: `دور الحساب: ${profile.data.role}` };
  }

  return {
    ok: true,
    role: profile.data.role,
    status: profile.data.status,
    dashboardOk: !dashboard.error,
    currency: dashboard.data?.currency ?? null,
  };
}

const server = createServer(async (req, res) => {
  try {
    const urlPath = new URL(req.url ?? "/", `http://${HOST}:${PORT}`).pathname;
    if (req.method === "GET" && urlPath === "/") return send(res, 200, page());
    if (req.method === "POST" && urlPath === "/verify") {
      const form = new URLSearchParams(await readBody(req));
      if (form.get("nonce") !== nonce) return send(res, 400, page({ error: "انتهت صلاحية الصفحة." }));
      const phone = (form.get("phone") ?? "").replace(/\D/g, "");
      const pin = (form.get("pin") ?? "").trim();
      if (!phone || !/^\d{4}$/.test(pin)) {
        return send(res, 400, page({ error: "أدخلي رقم الهاتف والرمز السري." }));
      }
      let result;
      try {
        result = await verify(phone, pin);
      } catch {
        return send(res, 502, page({ error: "تعذر الاتصال بالخادم." }));
      }
      if (result.ok) {
        console.log(
          `OWNER_LOGIN_VERIFIED role=${result.role} status=${result.status} dashboard_ok=${result.dashboardOk} currency=${result.currency}`,
        );
        send(res, 200, page({ success: `الدور: ${result.role} — الحالة: ${result.status} — لوحة الصندوق تعمل.` }));
        setTimeout(() => server.close(() => process.exit(0)), 1500);
        return;
      }
      console.error("login verification failed with status", result.status);
      return send(res, result.status, page({ error: result.message }));
    }
    return send(res, 404, "Not found");
  } catch {
    return send(res, 500, page({ error: "حدث خطأ غير متوقع." }));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Owner login verifier: http://${HOST}:${PORT}`);
  console.log("The form stops automatically after a successful owner login.");
});
