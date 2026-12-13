import { NavLink } from "react-router-dom";
import {
  Coins,
  FileBarChart,
  LayoutDashboard,
  LogOut,
  MoreHorizontal,
  ReceiptText,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import { BrandMark } from "@/components/ui/BrandMark";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { useAuth } from "@/contexts/AuthContext";
import { useApp } from "@/contexts/AppContext";
import { cn } from "@/lib/cn";

const BASE_ITEMS = [
  { to: "/", label: "الرئيسية", icon: LayoutDashboard, end: true },
  { to: "/members", label: "المشتركات", icon: Users },
  { to: "/contributions", label: "المساهمات", icon: Coins },
  { to: "/expenses", label: "المصروفات", icon: ReceiptText },
  { to: "/reports", label: "التقارير", icon: FileBarChart },
];

export function Sidebar() {
  const { profile, logout } = useAuth();
  const { settings } = useApp();
  const isOwner = profile?.role === "owner";

  const items = [
    ...BASE_ITEMS,
    ...(isOwner
      ? [
          { to: "/admins", label: "المسؤولات", icon: ShieldCheck },
          { to: "/settings", label: "الإعدادات", icon: Settings },
        ]
      : []),
    { to: "/more", label: "المزيد", icon: MoreHorizontal },
  ];

  return (
    <aside className="fixed inset-y-0 end-0 z-30 hidden w-[272px] flex-col border-e border-ink/7 bg-white/80 px-4 pb-5 pt-6 backdrop-blur-xl lg:flex">
      <div className="px-2">
        <BrandMark size="md" subtitle />
      </div>

      <div className="mt-4 rounded-2xl bg-sage-soft/50 px-3.5 py-3">
        <p className="text-[10.5px] font-bold text-muted">الصندوق الحالي</p>
        <p className="mt-0.5 truncate text-[13px] font-extrabold text-forest">
          {settings?.community_name ?? "Caisse Sammouga"}
        </p>
        <p className="mt-0.5 text-[10.5px] text-muted">السنة المالية {settings?.active_financial_year ?? "—"}</p>
      </div>

      <nav className="mt-4 flex-1 space-y-1" aria-label="التنقل الجانبي">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={"end" in item ? item.end : undefined}
              className={({ isActive }) =>
                cn(
                  "flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-[13.5px] font-bold transition-colors",
                  isActive
                    ? "bg-forest text-white shadow-[0_8px_18px_-12px_rgba(40,84,63,0.9)]"
                    : "text-muted hover:bg-sage-soft/60 hover:text-forest",
                )
              }
            >
              <Icon size={19} aria-hidden />
              {item.label}
            </NavLink>
          );
        })}
      </nav>

      {profile ? (
        <div className="mt-4 border-t border-ink/7 pt-4">
          <div className="flex items-center gap-2.5 px-1">
            <Avatar name={profile.full_name} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] font-extrabold text-ink">{profile.full_name}</p>
              <Badge tone={isOwner ? "gold" : "sage"} className="mt-0.5">
                {isOwner ? "مالكة الصندوق" : "مسؤولة"}
              </Badge>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-3 flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-[12.5px] font-bold text-muted transition hover:bg-danger-soft/60 hover:text-danger"
          >
            <LogOut size={16} aria-hidden />
            تسجيل الخروج
          </button>
        </div>
      ) : null}
    </aside>
  );
}
