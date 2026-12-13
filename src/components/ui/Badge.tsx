import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type Tone = "sage" | "gold" | "danger" | "muted" | "success" | "outline";

const TONES: Record<Tone, string> = {
  sage: "bg-sage-soft text-forest",
  gold: "bg-gold-soft text-[#846432]",
  danger: "bg-danger-soft text-[#a53d3d]",
  muted: "bg-[#f0efeb] text-muted",
  success: "bg-[#e3f1e8] text-[#2f6f4b]",
  outline: "border border-ink/10 bg-transparent text-muted",
};

interface BadgeProps {
  children: ReactNode;
  tone?: Tone;
  className?: string;
  dot?: boolean;
}

export function Badge({ children, tone = "sage", className, dot = false }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold leading-none",
        TONES[tone],
        className,
      )}
    >
      {dot ? <span className="size-1.5 rounded-full bg-current opacity-70" aria-hidden /> : null}
      {children}
    </span>
  );
}
