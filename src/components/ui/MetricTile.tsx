import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

interface MetricTileProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: "default" | "success" | "danger" | "gold";
  className?: string;
}

const TONES = {
  default: "bg-white text-forest",
  success: "bg-[#e9f3ed] text-[#2f6f4b]",
  danger: "bg-danger-soft text-[#a53d3d]",
  gold: "bg-gold-soft text-[#846432]",
};

export function MetricTile({ label, value, hint, icon, tone = "default", className }: MetricTileProps) {
  return (
    <div className={cn("card-surface rounded-2xl p-3.5", className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-muted">{label}</span>
        {icon ? (
          <span className={cn("grid size-7 place-items-center rounded-lg", TONES[tone])} aria-hidden>
            {icon}
          </span>
        ) : null}
      </div>
      <p className="amount mt-1.5 text-[16px] font-extrabold leading-6 text-ink">{value}</p>
      {hint ? <p className="mt-0.5 text-[10.5px] leading-5 text-muted">{hint}</p> : null}
    </div>
  );
}
