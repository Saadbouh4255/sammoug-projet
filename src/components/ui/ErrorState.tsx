import { RotateCw, TriangleAlert } from "lucide-react";
import { Button } from "./Button";
import { cn } from "@/lib/cn";

interface ErrorStateProps {
  message: string;
  onRetry?: () => void;
  title?: string;
  className?: string;
}

export function ErrorState({
  message,
  onRetry,
  title = "تعذر تحميل البيانات",
  className,
}: ErrorStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center rounded-3xl border border-danger/15 bg-danger-soft/40 px-6 py-8 text-center",
        className,
      )}
      role="alert"
    >
      <span className="mb-3 grid size-12 place-items-center rounded-2xl bg-white text-danger" aria-hidden>
        <TriangleAlert size={22} />
      </span>
      <h3 className="text-[15px] font-extrabold text-ink">{title}</h3>
      <p className="mt-1 max-w-sm text-[12.5px] leading-6 text-muted">{message}</p>
      {onRetry ? (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          <RotateCw size={15} aria-hidden />
          إعادة المحاولة
        </Button>
      ) : null}
    </div>
  );
}
