import { cn } from "@/lib/cn";

interface Option<T extends string> {
  value: T;
  label: string;
  count?: number;
}

interface SegmentedProps<T extends string> {
  options: Array<Option<T>>;
  value: T;
  onChange: (value: T) => void;
  label?: string;
  className?: string;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: SegmentedProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        "no-scrollbar flex gap-1 overflow-x-auto rounded-2xl bg-sage-soft/70 p-1",
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "min-h-10 flex-1 shrink-0 whitespace-nowrap rounded-xl px-3.5 text-[13px] font-bold transition-all",
              active
                ? "bg-white text-forest shadow-[0_2px_8px_-4px_rgba(36,53,44,0.25)]"
                : "text-muted hover:text-forest",
            )}
          >
            {option.label}
            {typeof option.count === "number" ? (
              <span
                className={cn(
                  "tabular ms-1.5 text-[11px] font-extrabold",
                  active ? "text-forest/70" : "text-muted/80",
                )}
              >
                {option.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
