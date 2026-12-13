import { useState } from "react";
import { Check, Download, MoreVertical, Share, Smartphone } from "lucide-react";
import { Sheet } from "./Sheet";
import { Button } from "./Button";
import { usePwa } from "@/contexts/PwaContext";
import { useToast } from "@/contexts/ToastContext";

/**
 * Install card: uses the native Android prompt when available, otherwise
 * explains the manual browser steps. Hidden entirely when already installed.
 */
export function InstallCard() {
  const { installed, canPrompt, isIOS, isSafari, install } = usePwa();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [instructions, setInstructions] = useState(false);

  if (installed) return null;

  const handleInstall = async () => {
    setBusy(true);
    try {
      const outcome = await install();
      if (outcome === "accepted" || outcome === "installed") {
        toast.success("تم تثبيت التطبيق على هاتفك.");
      } else if (outcome === "dismissed") {
        toast.info("لم يتم التثبيت. يمكنك المحاولة لاحقاً من هذا الزر.");
      } else {
        setInstructions(true);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className="card-surface relative overflow-hidden rounded-3xl p-5">
        <div
          className="pointer-events-none absolute -end-8 -top-10 size-36 rounded-full bg-gold-soft/70 blur-2xl"
          aria-hidden
        />
        <div className="relative flex items-start gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-forest text-gold">
            <Smartphone size={22} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-extrabold text-ink">ثبّتي التطبيق على هاتفك</h2>
            <p className="mt-1 text-[12.5px] leading-6 text-muted">
              افتحي الصندوق بسرعة من الشاشة الرئيسية، حتى بدون متصفح ظاهر.
            </p>
            <Button className="mt-3" size="sm" onClick={handleInstall} loading={busy}>
              <Download size={16} aria-hidden />
              تثبيت التطبيق على الهاتف
            </Button>
          </div>
        </div>
      </section>

      <Sheet
        open={instructions}
        onClose={() => setInstructions(false)}
        title="تثبيت التطبيق يدوياً"
        subtitle={isIOS ? "على iPhone وiPad عبر Safari" : "من قائمة المتصفح"}
      >
        <ol className="space-y-4">
          {isIOS ? (
            <>
              <Step icon={<Share size={18} />} title="افتحي صفحة المشاركة">
                اضغطي زر المشاركة <Share size={14} className="inline" aria-hidden /> في شريط Safari
                (أسفل الشاشة أو أعلاها).
              </Step>
              <Step icon={<MoreVertical size={18} />} title="اختاري «إضافة إلى الشاشة الرئيسية»">
                مرّري القائمة حتى تجدي «إضافة إلى الشاشة الرئيسية» ثم اضغطي «إضافة».
              </Step>
              <Step icon={<Check size={18} />} title="افتحي التطبيق من الأيقونة">
                ستظهر أيقونة Caisse Sammouga بين تطبيقاتك.{" "}
                {!isSafari ? "ملاحظة: على iPhone يجب استخدام Safari للتثبيت." : ""}
              </Step>
            </>
          ) : (
            <>
              <Step icon={<MoreVertical size={18} />} title="افتحي قائمة المتصفح">
                اضغطي على قائمة النقاط الثلاث في Chrome أو المتصفح الذي تستخدمينه.
              </Step>
              <Step icon={<Download size={18} />} title="اختاري «تثبيت التطبيق»">
                قد تظهر العبارة باسم «إضافة إلى الشاشة الرئيسية» أو «Install app».
              </Step>
              <Step icon={<Check size={18} />} title="أكّدي التثبيت">
                ستظهر أيقونة الصندوق مع تطبيقات هاتفك.
              </Step>
            </>
          )}
        </ol>
        {!canPrompt && !isIOS ? (
          <p className="mt-4 rounded-2xl bg-gold-soft/60 px-4 py-3 text-[12px] leading-6 text-[#6f5424]">
            إن لم يظهر خيار التثبيت، افتحي التطبيق في Chrome أو Edge، وتأكدي من أن الرابط يعمل عبر
            HTTPS.
          </p>
        ) : null}
        <Button fullWidth variant="secondary" className="mt-5" onClick={() => setInstructions(false)}>
          حسناً، فهمت
        </Button>
      </Sheet>
    </>
  );
}

function Step({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-sage-soft text-forest">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[13px] font-extrabold text-ink">{title}</p>
        <p className="mt-0.5 text-[12.5px] leading-6 text-muted">{children}</p>
      </div>
    </li>
  );
}
