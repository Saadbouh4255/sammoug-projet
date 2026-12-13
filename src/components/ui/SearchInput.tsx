import { Search, X } from "lucide-react";
import { cn } from "@/lib/cn";

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  className?: string;
  autoFocus?: boolean;
}

export function SearchInput({
  value,
  onChange,
  placeholder = "بحث…",
  label = "بحث",
  className,
  autoFocus = false,
}: SearchInputProps) {
  return (
    <div className={cn("relative", className)}>
      <Search
        size={18}
        className="pointer-events-none absolute inset-y-0 start-4 my-auto text-muted/80"
        aria-hidden
      />
      <input
        type="search"
        inputMode="search"
        autoFocus={autoFocus}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className="h-11 w-full rounded-2xl border border-ink/10 bg-white ps-11 pe-10 text-[14px] text-ink outline-none transition placeholder:text-muted/65 focus:border-forest/40 focus:ring-4 focus:ring-forest/8 [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="مسح البحث"
          className="absolute inset-y-0 end-1.5 my-auto grid size-8 place-items-center rounded-full text-muted transition hover:bg-canvas hover:text-ink"
        >
          <X size={15} />
        </button>
      ) : null}
    </div>
  );
}
