import { Link, Outlet } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useApp } from "@/contexts/AppContext";
import { BrandMark } from "@/components/ui/BrandMark";
import { Avatar } from "@/components/ui/Avatar";
import { OfflineBanner } from "@/components/ui/OfflineBanner";
import { Sidebar } from "./Sidebar";
import { BottomNav } from "./BottomNav";

export function AppLayout() {
  const { profile } = useAuth();
  const { settings } = useApp();

  return (
    <div className="min-h-dvh">
      <Sidebar />
      <OfflineBanner />

      <div className="lg:pe-[272px]">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-ink/6 bg-canvas/92 px-4 pb-2.5 pt-[max(env(safe-area-inset-top),0.625rem)] backdrop-blur-md lg:hidden">
          <BrandMark size="sm" />
          <Link
            to="/more"
            aria-label="حسابي والمزيد"
            className="flex items-center gap-2 rounded-full border border-ink/8 bg-white py-1 pe-2.5 ps-1 shadow-sm transition hover:border-forest/25"
          >
            <Avatar name={profile?.full_name ?? "؟"} size="sm" />
            <span className="max-w-28 truncate text-[11px] font-bold text-muted">
              {settings?.community_name ?? "الصندوق"}
            </span>
          </Link>
        </header>

        <main className="mx-auto w-full max-w-5xl px-4 pb-28 pt-4 lg:px-8 lg:pb-12 lg:pt-7">
          <Outlet />
        </main>
      </div>

      <BottomNav />
    </div>
  );
}
