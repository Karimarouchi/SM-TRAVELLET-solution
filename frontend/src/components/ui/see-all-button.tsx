import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronUp } from "lucide-react";

// Bouton « Voir les N » des listes d'actions (conseiller, gestionnaire) : bien visible, et un halo
// qui clignote tant que des actions restent cachées. Pas d'animation si l'utilisateur les a coupées.
export default function SeeAllButton({ total, expanded, onToggle, className }: { total: number; expanded: boolean; onToggle: () => void; className?: string }) {
  const { t } = useLanguage();
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={expanded}
      className={cn(
        "relative inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition",
        expanded ? "border border-line bg-white text-mid hover:border-brand hover:text-brand" : "bg-brand text-white shadow-lg shadow-brand/30 hover:bg-brand-hover",
        className
      )}
    >
      {!expanded && <span className="pointer-events-none absolute inset-0 rounded-full bg-brand/40 motion-safe:animate-ping" aria-hidden />}
      <span className="relative inline-flex items-center gap-1.5">
        {expanded ? (
          <>{t("Réduire", "Show less")} <ChevronUp className="h-3.5 w-3.5" aria-hidden /></>
        ) : (
          <>{t(`Voir les ${total} actions`, `See all ${total} actions`)} <ChevronDown className="h-3.5 w-3.5" aria-hidden /></>
        )}
      </span>
    </button>
  );
}
