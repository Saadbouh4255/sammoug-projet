import { initials } from "@/lib/format";
import { cn } from "@/lib/cn";

const PALETTE = [
  "bg-[#e4eee7] text-[#28543f]",
  "bg-[#f3ead9] text-[#846432]",
  "bg-[#e8eef2] text-[#3b5a6b]",
  "bg-[#f6e7e4] text-[#8b4a42]",
  "bg-[#ede9f4] text-[#574776]",
  "bg-[#e9f0ea] text-[#3f6751]",
];

function paletteFor(name: string): string {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) % 997;
  }
  return PALETTE[hash % PALETTE.length];
}

const SIZES = {
  sm: "size-9 text-[12px]",
  md: "size-11 text-sm",
  lg: "size-14 text-lg",
  xl: "size-[4.5rem] text-2xl",
};

interface AvatarProps {
  name: string;
  size?: keyof typeof SIZES;
  muted?: boolean;
  ring?: boolean;
  className?: string;
}

export function Avatar({ name, size = "md", muted = false, ring = false, className }: AvatarProps) {
  return (
    <span
      className={cn(
        "inline-grid shrink-0 select-none place-items-center rounded-full font-extrabold",
        paletteFor(name),
        SIZES[size],
        ring && "ring-2 ring-white/80",
        muted && "opacity-60 grayscale",
        className,
      )}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}
