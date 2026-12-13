import { CalendarDays } from "lucide-react";
import { MONTHS } from "@/lib/format";
import { cn } from "@/lib/cn";

interface MonthSelectorProps {
  year: number;
  month: number;
  onChange: (month: number) => void;
  className?: string;
}

export function MonthSelector({ year, month, onChange, className }: MonthSelectorProps) {
  return (
    <section className={cn("space-y-2", className)} aria-label="اختيار الشهر">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-muted">
          <CalendarDays size={14} aria-hidden />
          {MONTHS[month - 1]} {year}
        </span>
        <span className="text-[11px] text-muted/80">السنة المالية {year}</span>
      </div>
      <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="tablist" aria-label="الأشهر">
        {MONTHS.map((name, index) => {
          const value = index + 1;
          const active = value === month;
          return (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(value)}
              className={cn(
                "min-h-10 shrink-0 rounded-full px-4 text-[12.5px] font-bold transition-all",
                active
                  ? "bg-forest text-white shadow-[0_6px_14px_-8px_rgba(40,84,63,0.9)]"
                  : "border border-ink/8 bg-white text-muted hover:border-forest/25 hover:text-forest",
              )}
            >
              {name}
            </button>
          );
        })}
      </div>
    </section>
  );
}
