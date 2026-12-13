import { useEffect, useRef } from "react";
import { toLatinDigits } from "@/lib/phone";
import { cn } from "@/lib/cn";

interface PinInputProps {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  autoFocus?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  label?: string;
  id?: string;
}

/**
 * Four separate PIN boxes. Numeric only, masked, with paste, backspace and
 * auto-advance support. The PIN is never stored anywhere by this component.
 */
export function PinInput({
  value,
  onChange,
  length = 4,
  autoFocus = false,
  disabled = false,
  invalid = false,
  label = "الرمز السري",
  id,
}: PinInputProps) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = value.replace(/\D/g, "").slice(0, length);

  useEffect(() => {
    if (!autoFocus) return;
    const timer = window.setTimeout(() => refs.current[0]?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [autoFocus]);

  const commit = (next: string) => {
    onChange(next.replace(/\D/g, "").slice(0, length));
  };

  const setDigit = (index: number, digit: string) => {
    const next = digits.padEnd(length, " ").split("");
    next[index] = digit || " ";
    commit(next.join("").replace(/ /g, ""));
  };

  const focusBox = (index: number) => {
    const target = refs.current[Math.max(0, Math.min(length - 1, index))];
    target?.focus({ preventScroll: true });
    target?.select();
  };

  const fillFrom = (index: number, raw: string) => {
    const incoming = toLatinDigits(raw).replace(/\D/g, "");
    if (!incoming) return;
    const next = digits.padEnd(length, " ").split("");
    let cursor = index;
    for (const digit of incoming) {
      if (cursor >= length) break;
      next[cursor] = digit;
      cursor += 1;
    }
    commit(next.join("").replace(/ /g, ""));
    focusBox(Math.min(cursor, length - 1));
  };

  return (
    <div>
      <div
        className="flex items-center justify-center gap-2.5 sm:gap-3"
        dir="ltr"
        role="group"
        aria-label={label}
      >
        {Array.from({ length }).map((_, index) => (
          <input
            key={index}
            id={index === 0 ? id : undefined}
            ref={(element) => {
              refs.current[index] = element;
            }}
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={1}
            value={digits[index] ?? ""}
            disabled={disabled}
            autoComplete={index === 0 ? "one-time-code" : "off"}
            aria-label={`${label} — الرقم ${index + 1}`}
            aria-invalid={invalid || undefined}
            onChange={(event) => {
              const raw = event.target.value;
              const clean = toLatinDigits(raw).replace(/\D/g, "");
              if (!clean) {
                setDigit(index, "");
                return;
              }
              if (clean.length > 1) {
                fillFrom(index, clean);
                return;
              }
              setDigit(index, clean);
              if (index < length - 1) focusBox(index + 1);
            }}
            onKeyDown={(event) => {
              if (event.key === "Backspace") {
                if (digits[index]) {
                  event.preventDefault();
                  setDigit(index, "");
                  return;
                }
                if (index > 0) {
                  event.preventDefault();
                  setDigit(index - 1, "");
                  focusBox(index - 1);
                }
                return;
              }
              if (event.key === "ArrowLeft" && index < length - 1) {
                event.preventDefault();
                focusBox(index + 1);
                return;
              }
              if (event.key === "ArrowRight" && index > 0) {
                event.preventDefault();
                focusBox(index - 1);
                return;
              }
              if (/^\d$/.test(event.key)) {
                event.preventDefault();
                const next = digits.padEnd(length, " ").split("");
                next[index] = event.key;
                commit(next.join("").replace(/ /g, ""));
                if (index < length - 1) focusBox(index + 1);
              }
            }}
            onPaste={(event) => {
              event.preventDefault();
              fillFrom(index, event.clipboardData.getData("text"));
            }}
            onFocus={(event) => event.currentTarget.select()}
            className={cn(
              "h-14 w-12 rounded-2xl border bg-white text-center text-2xl font-extrabold text-ink outline-none transition-all sm:h-16 sm:w-14",
              "border-ink/12 shadow-[0_1px_0_rgba(255,255,255,0.9)_inset] focus:border-forest/50 focus:ring-4 focus:ring-forest/10",
              invalid && "border-danger/60 bg-danger-soft/40 focus:border-danger focus:ring-danger/10",
              disabled && "opacity-55",
            )}
          />
        ))}
      </div>
    </div>
  );
}
