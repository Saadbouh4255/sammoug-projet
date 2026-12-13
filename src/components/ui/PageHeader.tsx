import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/cn";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  backTo?: string;
  action?: ReactNode;
  className?: string;
}

export function PageHeader({ title, subtitle, backTo, action, className }: PageHeaderProps) {
  return (
    <header className={cn("flex items-start justify-between gap-3", className)}>
      <div className="flex min-w-0 items-start gap-2.5">
        {backTo ? (
          <Link
            to={backTo}
            aria-label="رجوع"
            className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-full border border-ink/8 bg-white text-forest transition hover:border-forest/25 hover:bg-sage-soft/50"
          >
            <ArrowRight size={19} />
          </Link>
        ) : null}
        <div className="min-w-0">
          <h1 className="text-[22px] font-extrabold leading-8 tracking-tight text-ink">{title}</h1>
          {subtitle ? <p className="mt-0.5 text-[13px] leading-6 text-muted">{subtitle}</p> : null}
        </div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}
