import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

/** A thin, non-blocking banner while the device is offline. */
export function OfflineBanner() {
  const [offline, setOffline] = useState(
    () => typeof navigator !== "undefined" && navigator.onLine === false,
  );

  useEffect(() => {
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      className="fixed inset-x-0 top-0 z-[95] flex items-center justify-center gap-2 bg-[#6f5424] px-4 pb-2 pt-[max(env(safe-area-inset-top),0.5rem)] text-[12px] font-bold text-white shadow-lg"
      role="status"
    >
      <WifiOff size={15} className="shrink-0" aria-hidden />
      <span>لا يوجد اتصال بالإنترنت. يمكنك تصفح المعروض، لكن الحفظ يحتاج اتصالاً.</span>
    </div>
  );
}
