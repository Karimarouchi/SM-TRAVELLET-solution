import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronUp } from "lucide-react";

// Bouton « Voir les N » des listes d'actions (conseiller, gestionnaire) : violet plein, bien visible,
// sans clignotement (audit unslop).
export default function SeeAllButton({ total, expanded, onToggle, className }: { total: number; expanded: boolean; onToggle: () => void; className?: string }) {
  const { t } = useLanguage();
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={expanded}
      className={cn(
        "relative inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97]",
        expanded ? "border border-line bg-white text-mid hover:border-brand hover:text-brand" : "bg-brand text-white hover:bg-brand-hover",
        className
      )}
    >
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
