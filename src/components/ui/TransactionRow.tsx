import type { ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";

interface TransactionRowProps {
  kind: "contribution" | "expense";
  title: string;
  subtitle?: string;
  amountMinor: number;
  onClick?: () => void;
  trailing?: ReactNode;
  className?: string;
}

export function TransactionRow({
  kind,
  title,
  subtitle,
  amountMinor,
  onClick,
  trailing,
  className,
}: TransactionRowProps) {
  const isContribution = kind === "contribution";
  const Icon = isContribution ? ArrowDownLeft : ArrowUpRight;
  const content = (
    <>
      <span
        className={cn(
          "grid size-10 shrink-0 place-items-center rounded-xl",
          isContribution ? "bg-[#e3f1e8] text-[#2f6f4b]" : "bg-danger-soft text-[#a53d3d]",
        )}
        aria-hidden
      >
        <Icon size={18} />
      </span>
      <span className="min-w-0 flex-1 text-start">
        <span className="block truncate text-[13.5px] font-bold text-ink">{title}</span>
        {subtitle ? (
          <span className="mt-0.5 block truncate text-[11px] leading-5 text-muted">{subtitle}</span>
        ) : null}
      </span>
      <span className="shrink-0 text-end">
        <span
          className={cn(
            "amount block text-[13.5px] font-extrabold",
            isContribution ? "text-[#2f6f4b]" : "text-[#a53d3d]",
          )}
        >
          {isContribution ? "+" : "−"} {formatMoney(amountMinor)}
        </span>
        {trailing ? <span className="mt-1 block text-[10.5px] text-muted">{trailing}</span> : null}
      </span>
    </>
  );

  const base = "flex w-full items-center gap-3 rounded-2xl px-3 py-2.5";

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={cn(base, "text-start transition hover:bg-canvas active:bg-sage-soft/40", className)}
      >
        {content}
      </button>
    );
  }

  return <div className={cn(base, className)}>{content}</div>;
}
