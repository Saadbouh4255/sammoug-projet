import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "gold";
type Size = "sm" | "md" | "lg" | "icon";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  fullWidth?: boolean;
  children?: ReactNode;
}

const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-forest text-white shadow-[0_10px_24px_-14px_rgba(40,84,63,0.8)] hover:bg-forest-deep active:bg-forest-deep",
  secondary: "bg-sage-soft text-forest hover:bg-[#dfe8e1] active:bg-[#d7e2da]",
  outline: "border border-forest/20 bg-white text-forest hover:border-forest/40 hover:bg-canvas",
  ghost: "text-muted hover:bg-sage-soft/70 hover:text-forest",
  danger: "bg-danger text-white hover:bg-[#b44343] active:bg-[#a33c3c]",
  gold: "bg-gold text-[#2f2a20] hover:bg-[#b8965f] active:bg-[#ad8c57]",
};

const SIZES: Record<Size, string> = {
  sm: "min-h-11 px-4 text-sm gap-2 rounded-xl",
  md: "min-h-12 px-5 text-[15px] gap-2.5 rounded-2xl",
  lg: "min-h-14 px-6 text-base gap-3 rounded-2xl",
  icon: "size-11 rounded-full p-0",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  fullWidth = false,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        "inline-flex select-none items-center justify-center font-bold transition-all duration-200 active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-55 disabled:active:scale-100",
        VARIANTS[variant],
        SIZES[size],
        fullWidth && "w-full",
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 size={18} className="animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}
