import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { Sheet } from "./Sheet";
import { Avatar } from "./Avatar";
import { Badge } from "./Badge";
import { SearchInput } from "./SearchInput";
import { EmptyState } from "./EmptyState";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { MemberBasic } from "@/types";

interface MemberPickerProps {
  open: boolean;
  onClose: () => void;
  members: MemberBasic[];
  onSelect: (member: MemberBasic) => void;
  selectedId?: string | null;
  title?: string;
  loading?: boolean;
}

export function MemberPicker({
  open,
  onClose,
  members,
  onSelect,
  selectedId,
  title = "اختيار المشتركة",
  loading = false,
}: MemberPickerProps) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return members;
    return members.filter(
      (member) =>
        member.full_name.toLowerCase().includes(needle) ||
        (member.phone ?? "").includes(needle.replace(/\D/g, "")),
    );
  }, [members, query]);

  return (
    <Sheet open={open} onClose={onClose} title={title} subtitle="ابحثي بالاسم أو رقم الهاتف." size="tall">
      <div className="sticky -top-2 z-10 -mx-1 bg-white px-1 pb-3 pt-1">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="اسم المشتركة أو رقم الهاتف…"
          autoFocus
        />
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="skeleton h-14 rounded-2xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title={query ? "لا توجد نتائج" : "لا توجد مشتركات بعد"}
          description={query ? "جرّبي اسماً آخر أو جزءاً من رقم الهاتف." : "أضيفي أول مشتركة من صفحة المشتركات."}
        />
      ) : (
        <ul className="space-y-1.5">
          {filtered.map((member) => {
            const selected = member.id === selectedId;
            return (
              <li key={member.id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelect(member);
                    onClose();
                  }}
                  className={cn(
                    "flex min-h-14 w-full items-center gap-3 rounded-2xl border px-3 py-2 text-start transition",
                    selected
                      ? "border-forest/30 bg-sage-soft/50"
                      : "border-transparent hover:border-ink/8 hover:bg-canvas",
                  )}
                >
                  <Avatar name={member.full_name} size="sm" muted={!member.is_active} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[13.5px] font-bold text-ink">{member.full_name}</span>
                      {!member.is_active ? <Badge tone="muted">مؤرشفة</Badge> : null}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-muted">
                      انضمت في {formatDate(member.joined_at)}
                    </span>
                  </span>
                  {selected ? (
                    <span className="grid size-6 place-items-center rounded-full bg-forest text-white">
                      <Check size={14} aria-hidden />
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}
