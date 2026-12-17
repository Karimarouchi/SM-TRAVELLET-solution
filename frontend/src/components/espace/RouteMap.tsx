import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Plane } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

// Le dossier de l'étudiant dessiné comme un itinéraire de vol : Tunisie → Documents → Université → Visa → destination.
// L'avion est posé à l'étape réelle du dossier. Seul mouvement de la page : la ligne parcourue se trace au chargement.

const STAGE_INDEX: Record<string, number> = { DOCUMENTS: 1, UNIVERSITY_APPLICATION: 2, VISA: 3, COMPLETED: 4 };

export default function RouteMap({ dossierStage, finished, country }: { dossierStage: string; finished: boolean; country: string }) {
  const { t } = useLanguage();
  const reduced = useReducedMotion();
  const destination = country || t("Destination", "Destination");
  const stops = [
    { key: "origin", label: "Tunisie" },
    { key: "docs", label: t("Documents", "Documents") },
    { key: "uni", label: t("Université", "University") },
    { key: "visa", label: t("Visa", "Visa") },
    { key: "arrival", label: destination }
  ];
  const current = finished ? 4 : STAGE_INDEX[dossierStage] ?? 1;
  const progress = (current / (stops.length - 1)) * 100;
  const ease = [0.23, 1, 0.32, 1] as const;

  return (
    <div className="mt-8" role="img" aria-label={t(`Votre dossier : étape ${stops[current].label}, vers ${destination}`, `Your file: step ${stops[current].label}, towards ${destination}`)}>
      <div className="relative mx-3 h-10">
        {/* Trajet restant (pointillés) puis trajet parcouru (trait plein, couleur soleil). */}
        <span className="absolute left-0 right-0 top-1/2 -translate-y-1/2 border-t-2 border-dashed border-white/25" aria-hidden />
        <motion.span
          className="absolute left-0 top-1/2 h-[3px] -translate-y-1/2 origin-left rounded-full bg-[#c4b5fd]"
          style={{ width: `${progress}%` }}
          initial={reduced ? false : { scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 1.1, delay: 0.2, ease }}
          aria-hidden
        />
        {stops.map((stop, index) => {
          const left = (index / (stops.length - 1)) * 100;
          const done = index < current || (finished && index === current);
          return (
            <span
              key={stop.key}
              className={cn(
                "absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full",
                done ? "bg-[#c4b5fd]" : index === current ? "bg-brand-dark ring-2 ring-[#c4b5fd]" : "bg-brand-dark ring-2 ring-white/35"
              )}
              style={{ left: `${left}%` }}
              aria-hidden
            />
          );
        })}
        {/* L'avion, à l'étape en cours. */}
        <motion.span
          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
          initial={reduced ? { left: `${progress}%` } : { left: "0%" }}
          animate={{ left: `${progress}%` }}
          transition={{ duration: 1.1, delay: 0.2, ease }}
          aria-hidden
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-brand shadow-[0_6px_18px_rgba(46,16,101,.45)]">
            <Plane className="h-[18px] w-[18px] rotate-45" />
          </span>
        </motion.span>
      </div>
      {/* Chaque nom est posé exactement sous son point. Sur téléphone : départ, étape en cours et arrivée seulement. */}
      <ol className="relative mx-3 mt-2 h-5 text-[11px] sm:text-xs">
        {stops.map((stop, index) => {
          const left = (index / (stops.length - 1)) * 100;
          const edge = index === 0 ? "left" : index === stops.length - 1 ? "right" : "middle";
          const keyStop = index === 0 || index === current || index === stops.length - 1;
          return (
            <li
              key={stop.key}
              className={cn(
                "absolute top-0 whitespace-nowrap",
                edge === "left" ? "" : edge === "right" ? "-translate-x-full" : "-translate-x-1/2",
                !keyStop && "hidden sm:block",
                index === current ? "font-bold text-white" : index < current ? "text-violet-100/80" : "text-violet-200/50"
              )}
              style={{ left: `${left}%` }}
            >
              {stop.label}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
