#!/usr/bin/env node
/**
 * Local, one-time owner bootstrap form.
 *
 * The PIN is typed into a local page and forwarded straight to the
 * `bootstrap-owner` Edge Function. It is never printed to the terminal,
 * written to disk, or logged. Stop the server after the owner is created.
 */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const PORT = Number(process.env.BOOTSTRAP_PORT ?? 8787);
const HOST = "127.0.0.1";

function readEnvFile(path) {
  const values = {};
  const text = readFileSync(path, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

const env = { ...readEnvFile(".env"), ...readEnvFile(".secrets.local.env") };
const supabaseUrl = env.VITE_SUPABASE_URL?.replace(/\/+$/, "");
const anonKey = env.VITE_SUPABASE_ANON_KEY;
const bootstrapSecret = env.BOOTSTRAP_SECRET;

if (!supabaseUrl || !anonKey || !bootstrapSecret) {
  console.error(
    "Missing VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY or BOOTSTRAP_SECRET.",
  );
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
<title>إنشاء حساب المالكة</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: grid; place-items: center;
    font-family: "Segoe UI", Tahoma, Arial, sans-serif;
    background: #f3f7f4; color: #173a2b; padding: 24px;
  }
  main {
    width: min(440px, 100%); background: #fff; border-radius: 20px;
    border: 1px solid #d8e6dc; box-shadow: 0 18px 50px rgba(23, 58, 43, .12);
    padding: 28px;
  }
  h1 { margin: 0 0 6px; font-size: 22px; }
  p.hint { margin: 0 0 22px; color: #52705f; font-size: 14px; line-height: 1.7; }
  label { display: block; margin: 14px 0 6px; font-weight: 600; font-size: 14px; }
  input {
    width: 100%; padding: 12px 14px; font-size: 16px; border-radius: 12px;
    border: 1px solid #b9d2c2; background: #fbfdfb; color: inherit;
  }
  input:focus { outline: 2px solid #2f7d57; outline-offset: 1px; }
  input[inputmode="numeric"] { letter-spacing: .5em; text-align: center; font-size: 20px; }
  button {
    width: 100%; margin-top: 22px; padding: 13px 16px; border: 0; cursor: pointer;
    border-radius: 12px; font-size: 16px; font-weight: 700; color: #fff;
    background: linear-gradient(135deg, #1f6b47, #2f8a5e);
  }
  button:disabled { opacity: .55; cursor: wait; }
  .note { margin-top: 14px; font-size: 12px; color: #6a8274; line-height: 1.6; }
  .msg { margin: 0 0 16px; padding: 12px 14px; border-radius: 12px; font-size: 14px; line-height: 1.6; }
  .msg.error { background: #fdecec; color: #8a1f1f; border: 1px solid #f3c7c7; }
  .msg.success { background: #e8f7ee; color: #145c38; border: 1px solid #bfe6cf; }
  .ok { text-align: center; }
  .ok h1 { color: #145c38; }
</style>
</head>
<body>
<main>
${
  success
    ? `<div class="ok">
        <h1>تم إنشاء حساب المالكة</h1>
        <p class="hint">${esc(success)}</p>
        <p class="note">يمكنك إغلاق هذه الصفحة الآن. سيتم تعطيل مفتاح التهيئة تلقائياً.</p>
      </div>`
    : `<h1>إنشاء حساب المالكة</h1>
      <p class="hint">هذه الصفحة محلية ولا تُرسل البيانات إلى أي جهة غير مشروعك على Supabase. لن يظهر الرمز السري في المحادثة أو السجلات.</p>
      ${error ? `<p class="msg error">${esc(error)}</p>` : ""}
      <form method="POST" action="/bootstrap" autocomplete="off">
        <input type="hidden" name="nonce" value="${nonce}">
        <label for="full_name">اسم المالكة الكامل</label>
        <input id="full_name" name="full_name" required minlength="2" maxlength="80" autocomplete="name">
        <label for="phone">رقم الهاتف</label>
        <input id="phone" name="phone" required inputmode="tel" maxlength="20" autocomplete="tel" placeholder="مثال: 22222222">
        <label for="pin">الرمز السري (4 أرقام)</label>
        <input id="pin" name="pin" required inputmode="numeric" pattern="[0-9]{4}" maxlength="4" type="password" autocomplete="new-password">
        <label for="pin_confirm">تأكيد الرمز السري</label>
        <input id="pin_confirm" name="pin_confirm" required inputmode="numeric" pattern="[0-9]{4}" maxlength="4" type="password" autocomplete="new-password">
        <button type="submit">إنشاء حساب المالكة</button>
        <p class="note">اختر أربعة أرقام غير متكررة وغير متسلسلة. لا تشارك هذا الرمز مع أي شخص.</p>
      </form>`
}
</main>
${success ? "" : `<script>
  const form = document.querySelector("form");
  form.addEventListener("submit", () => {
    const button = form.querySelector("button");
    button.disabled = true;
    button.textContent = "جارٍ الإنشاء…";
  });
</script>`}
</body>
</html>`;
}

function send(res, status, body, contentType = "text/html; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": contentType,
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

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://${HOST}:${PORT}`);
    if (req.method === "GET" && url.pathname === "/") {
      return send(res, 200, page());
    }
    if (req.method === "POST" && url.pathname === "/bootstrap") {
      const form = new URLSearchParams(await readBody(req));
      if (form.get("nonce") !== nonce) {
        return send(res, 400, page({ error: "انتهت صلاحية الصفحة. أعد تحميلها." }));
      }
      const payload = {
        full_name: form.get("full_name") ?? "",
        phone: form.get("phone") ?? "",
        pin: form.get("pin") ?? "",
        pin_confirm: form.get("pin_confirm") ?? "",
      };
      if (!/^\d{4}$/.test(payload.pin)) {
        return send(res, 400, page({ error: "الرمز السري يجب أن يتكون من 4 أرقام." }));
      }
      if (payload.pin !== payload.pin_confirm) {
        return send(res, 400, page({ error: "الرمزان السريان غير متطابقين." }));
      }

      let response;
      try {
        response = await fetch(`${supabaseUrl}/functions/v1/bootstrap-owner`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: anonKey,
            "x-bootstrap-secret": bootstrapSecret,
          },
          body: JSON.stringify(payload),
        });
      } catch {
        return send(res, 502, page({ error: "تعذر الاتصال بالخادم. تحقق من الشبكة." }));
      }

      const text = await response.text();
      let result = {};
      try {
        result = text ? JSON.parse(text) : {};
      } catch {
        result = {};
      }

      if (response.ok && result.ok) {
        console.log("Owner account created:", result.owner?.id ?? "unknown");
        const successMessage = "تم إنشاء حساب المالكة بنجاح. يمكنك تسجيل الدخول الآن بالهاتف والرمز السري.";
        send(res, 200, page({ success: successMessage }));
        setTimeout(() => server.close(() => process.exit(0)), 1500);
        return;
      }

      console.error("Bootstrap failed with status", response.status, "code:", result.error ?? "unknown");
      return send(
        res,
        response.status >= 400 && response.status < 500 ? response.status : 502,
        page({ error: typeof result.message === "string" ? result.message : "تعذر إنشاء الحساب. حاولي مرة أخرى." }),
      );
    }
    return send(res, 404, "Not found", "text/plain; charset=utf-8");
  } catch (error) {
    console.error("local bootstrap error:", error instanceof Error ? error.message : "unknown");
    return send(res, 500, page({ error: "حدث خطأ غير متوقع." }));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Owner setup form: http://${HOST}:${PORT}`);
  console.log("The form stops automatically after a successful owner creation.");
});
