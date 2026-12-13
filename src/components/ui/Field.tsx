import {
  forwardRef,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

interface FieldProps {
  label: string;
  htmlFor?: string;
  hint?: ReactNode;
  error?: string | null;
  required?: boolean;
  className?: string;
  children: ReactNode;
}

export function Field({ label, htmlFor, hint, error, required, className, children }: FieldProps) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={htmlFor} className="text-[13px] font-bold text-ink">
          {label}
          {required ? (
            <span className="ms-1 text-danger" aria-hidden>
              *
            </span>
          ) : null}
        </label>
        {hint ? <span className="text-[11px] text-muted">{hint}</span> : null}
      </div>
      {children}
      {error ? (
        <p className="text-xs font-semibold leading-5 text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  leading?: ReactNode;
  invalid?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, leading, invalid = false, ...rest },
  ref,
) {
  return (
    <div className="relative">
      {leading ? (
        <span className="pointer-events-none absolute inset-y-0 start-4 flex items-center text-muted">
          {leading}
        </span>
      ) : null}
      <input
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(
          "h-12 w-full rounded-2xl border border-ink/10 bg-white px-4 text-[15px] text-ink outline-none transition placeholder:text-muted/65",
          "focus:border-forest/45 focus:ring-4 focus:ring-forest/8",
          Boolean(leading) && "ps-11",
          invalid && "border-danger/60 bg-danger-soft/25 focus:border-danger focus:ring-danger/10",
          className,
        )}
        {...rest}
      />
    </div>
  );
});

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, invalid = false, rows = 3, ...rest },
  ref,
) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      aria-invalid={invalid || undefined}
      className={cn(
        "w-full resize-none rounded-2xl border border-ink/10 bg-white px-4 py-3 text-[15px] leading-7 text-ink outline-none transition placeholder:text-muted/65",
        "focus:border-forest/45 focus:ring-4 focus:ring-forest/8",
        invalid && "border-danger/60 bg-danger-soft/25 focus:border-danger focus:ring-danger/10",
        className,
      )}
      {...rest}
    />
  );
});

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, invalid = false, children, ...rest },
  ref,
) {
  return (
    <div className="relative">
      <select
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(
          "h-12 w-full appearance-none rounded-2xl border border-ink/10 bg-white px-4 pe-10 text-[15px] text-ink outline-none transition",
          "focus:border-forest/45 focus:ring-4 focus:ring-forest/8",
          invalid && "border-danger/60 bg-danger-soft/25",
          className,
        )}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown
        size={18}
        className="pointer-events-none absolute inset-y-0 end-3.5 my-auto text-muted"
        aria-hidden
      />
    </div>
  );
});
