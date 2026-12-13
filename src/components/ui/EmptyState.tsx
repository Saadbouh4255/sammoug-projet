import type { ReactNode } from "react";
import { Inbox } from "lucide-react";
import { cn } from "@/lib/cn";

interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ title, description, icon, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-3xl border border-dashed border-ink/12 bg-white/70 px-6 py-10 text-center",
        className,
      )}
    >
      <span className="mb-3 grid size-14 place-items-center rounded-2xl bg-sage-soft text-forest" aria-hidden>
        {icon ?? <Inbox size={24} />}
      </span>
      <h3 className="text-[15px] font-extrabold text-ink">{title}</h3>
      {description ? <p className="mt-1 max-w-xs text-[12.5px] leading-6 text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
