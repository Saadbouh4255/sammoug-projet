import { cn } from "@/lib/cn";

interface BrandMarkProps {
  size?: "sm" | "md" | "lg";
  tone?: "dark" | "light";
  showText?: boolean;
  subtitle?: boolean;
  className?: string;
}

const MARK_SIZES = {
  sm: "size-9 rounded-[12px]",
  md: "size-11 rounded-[15px]",
  lg: "size-14 rounded-[19px]",
};

export function BrandMark({
  size = "md",
  tone = "dark",
  showText = true,
  subtitle = false,
  className,
}: BrandMarkProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        className={cn(
          "relative grid shrink-0 place-items-center overflow-hidden bg-forest shadow-[0_8px_18px_-10px_rgba(40,84,63,0.8)]",
          MARK_SIZES[size],
        )}
        aria-hidden
      >
        <span className="absolute inset-0 bg-[radial-gradient(circle_at_28%_22%,rgba(255,255,255,0.16),transparent_55%)]" />
        <svg viewBox="0 0 48 48" className="relative size-[62%]" fill="none">
          <path
            d="M24 6.5 29.2 18.8 41.5 24 29.2 29.2 24 41.5 18.8 29.2 6.5 24 18.8 18.8Z"
            stroke="#C5A46D"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="24" r="4.1" fill="#C5A46D" />
        </svg>
      </span>
      {showText ? (
        <span className="min-w-0 leading-tight">
          <span
            className={cn(
              "block truncate text-[16px] font-extrabold tracking-tight",
              tone === "light" ? "text-white" : "text-ink",
            )}
          >
            Caisse Sammouga
          </span>
          {subtitle ? (
            <span
              className={cn(
                "mt-0.5 block truncate text-[10.5px] font-semibold",
                tone === "light" ? "text-white/60" : "text-muted",
              )}
            >
              إدارة الصندوق الخيري
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
