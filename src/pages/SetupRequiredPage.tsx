import { BrandMark } from "@/components/ui/BrandMark";
import { Info, ShieldCheck, Terminal } from "lucide-react";

/** Shown when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are missing. */
export function SetupRequiredPage() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-lg">
        <div className="mb-5 flex justify-center">
          <BrandMark size="lg" subtitle />
        </div>
        <section className="card-surface rounded-[1.75rem] p-5 sm:p-6">
          <span className="grid size-12 place-items-center rounded-2xl bg-gold-soft text-[#846432]">
            <Terminal size={22} aria-hidden />
          </span>
          <h1 className="mt-3 text-[20px] font-extrabold text-ink">يلزم إعداد الاتصال أولاً</h1>
          <p className="mt-1 text-[12.5px] leading-6 text-muted">
            لم يجد التطبيق بيانات مشروع Supabase. أضيفي المتغيرين التاليين في ملف{" "}
            <code className="rounded bg-canvas px-1.5 py-0.5 text-[11px] font-bold text-forest" dir="ltr">
              .env
            </code>{" "}
            ثم أعيدي تشغيل خادم التطوير أو أعدي بناء التطبيق.
          </p>

          <pre
            className="mt-4 overflow-x-auto rounded-2xl bg-[#1e2b24] p-4 text-[11px] leading-6 text-[#d6e4da]"
            dir="ltr"
          >
            <code>{`VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-or-publishable-key>`}</code>
          </pre>

          <ol className="mt-4 space-y-2 text-[12px] leading-6 text-muted">
            <li>1. أنشئي مشروعاً في Supabase (الخطة المجانية كافية).</li>
            <li>2. من Project Settings ← API انسخي Project URL ومفتاح anon/publishable.</li>
            <li>3. ضعي القيمتين في ملف .env وأعيدي تشغيل التطبيق.</li>
            <li>4. طبّقي ملفات SQL وانشري دوال Edge حسب دليل README.</li>
          </ol>

          <div className="mt-4 flex items-start gap-2 rounded-2xl bg-sage-soft/60 px-4 py-3 text-[11.5px] leading-6 text-forest">
            <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden />
            <p>
              مفتاح anon آمن للعرض في المتصفح عند تفعيل RLS. لا تضعي مفتاح{" "}
              <span className="font-bold" dir="ltr">
                service_role
              </span>{" "}
              في أي متغير يبدأ بـ VITE_ أو في أي ملف يصل إلى المتصفح.
            </p>
          </div>

          <p className="mt-4 flex items-center gap-1.5 text-[10.5px] text-muted">
            <Info size={13} aria-hidden />
            راجعي README.md للدليل الكامل خطوة بخطوة.
          </p>
        </section>
      </div>
    </div>
  );
}
