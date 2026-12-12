import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { fetchMyPriorityActions, type PriorityActionItem } from "@/lib/auth";
import PriorityActionButtons from "@/components/PriorityActionButtons";
import { cn } from "@/lib/utils";

// Actions prioritaires du gestionnaire de dossiers (ex. dossier visa non déposé depuis 15 jours).
export default function RdvPriorityActions() {
  const [items, setItems] = useState<PriorityActionItem[]>([]);

  useEffect(() => {
    fetchMyPriorityActions().then((r) => setItems(r.items || [])).catch(() => setItems([]));
  }, []);

  if (!items.length) return null;

  return (
    <section className="mt-6" aria-label="Actions prioritaires">
      <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-bold text-dark">
        <AlertTriangle className="h-5 w-5 text-red-500" aria-hidden /> Actions prioritaires
        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-red-100 px-2 text-xs font-extrabold text-red-700">{items.length}</span>
      </h2>
      <div className="grid gap-3 md:grid-cols-2">
        {items.map((item) => {
          const danger = item.tone === "danger";
          return (
            <div
              key={item.key}
              className={cn(
                "rounded-2xl border p-4",
                danger ? "border-red-100 bg-gradient-to-r from-red-50 to-white" : "border-amber-100 bg-gradient-to-r from-amber-50 to-white",
              )}
            >
              <p className="font-display text-[15px] font-bold text-dark">{item.student}</p>
              <span className={cn("mt-2 inline-block rounded-lg px-2.5 py-1 text-[11px] font-semibold", danger ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700")}>
                {item.problem}
              </span>
              {item.link && (
                <Link to={item.link} className={cn("mt-2 flex items-center gap-1 text-[11px] font-bold", danger ? "text-red-700" : "text-amber-700")}>
                  {item.actionLabel || "Ouvrir"} <ArrowRight className="h-3 w-3" />
                </Link>
              )}
              <PriorityActionButtons
                actionKey={item.key}
                onDone={() => setItems((list) => list.filter((i) => i.key !== item.key))}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
