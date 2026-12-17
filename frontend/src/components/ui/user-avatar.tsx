import { mediaUrl } from "@/lib/auth";
import { cn } from "@/lib/utils";

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
}

const SIZES = {
  sm: "h-7 w-7 text-[10px]",
  md: "h-12 w-12 text-sm",
  lg: "h-10 w-10 text-xs",
  xl: "h-20 w-20 text-2xl",
  hero: "h-28 w-28 text-3xl"
};

export function UserAvatar({
  name,
  src,
  size = "md",
  className
}: {
  name: string;
  src?: string | null;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const photo = mediaUrl(src);
  return (
    <span
      className={cn(
        "relative block shrink-0 overflow-hidden rounded-full bg-brand-light font-semibold text-brand",
        SIZES[size],
        className
      )}
    >
      {photo ? (
        <img src={photo} alt="" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center">{initials(name || "?")}</span>
      )}
    </span>
  );
}
