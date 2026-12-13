import { NavLink } from "react-router-dom";
import { Coins, LayoutDashboard, MoreHorizontal, ReceiptText, Users } from "lucide-react";
import { cn } from "@/lib/cn";

const ITEMS = [
  { to: "/", label: "الرئيسية", icon: LayoutDashboard, end: true },
  { to: "/members", label: "المشتركات", icon: Users },
  { to: "/contributions", label: "المساهمات", icon: Coins },
  { to: "/expenses", label: "المصروفات", icon: ReceiptText },
  { to: "/more", label: "المزيد", icon: MoreHorizontal },
];

export function BottomNav() {
  return (
    <nav
      aria-label="التنقل الرئيسي"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-ink/7 bg-white/95 pb-[max(env(safe-area-inset-bottom),0.4rem)] backdrop-blur-md lg:hidden"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5 gap-0.5 px-1.5 pt-1">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  "group flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl px-1 py-1 text-[10.5px] font-bold transition-colors",
                  isActive ? "text-forest" : "text-muted/80 hover:text-forest",
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cn(
                      "grid h-7 min-w-12 place-items-center rounded-full transition-all",
                      isActive ? "bg-sage-soft text-forest" : "bg-transparent",
                    )}
                  >
                    <Icon size={19} strokeWidth={isActive ? 2.4 : 2} aria-hidden />
                  </span>
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
