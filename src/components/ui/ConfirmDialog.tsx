import { useEffect, useState, type ReactNode } from "react";
import { Sheet } from "./Sheet";
import { Button } from "./Button";
import { cn } from "@/lib/cn";

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  requireText?: string;
  loading?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "تأكيد",
  cancelLabel = "إلغاء",
  danger = false,
  requireText,
  loading = false,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState("");

  useEffect(() => {
    if (!open) setTyped("");
  }, [open]);

  const blocked = Boolean(requireText) && typed.trim() !== requireText;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            onClick={() => void onConfirm()}
            loading={loading}
            disabled={blocked}
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <div className={cn("space-y-4 text-[14px] leading-7 text-muted", danger && "text-ink")}>
        {description}
        {requireText ? (
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-ink">
              اكتبي كلمة «{requireText}» للتأكيد
            </span>
            <input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              className="h-12 w-full rounded-xl border border-ink/10 bg-canvas px-4 text-ink outline-none focus:border-forest/40"
              autoComplete="off"
            />
          </label>
        ) : null}
      </div>
    </Sheet>
  );
}
