import { useState } from "react";
import { BellOff, CheckCheck } from "lucide-react";
import { actOnPriorityAction } from "@/lib/auth";

// Boutons « Reporter » / « Terminer » d'une action prioritaire.
// Reporter : l'alerte disparaît puis revient automatiquement (la date de retour dépend du type).
// Terminer : l'alerte ne s'affiche plus.
export default function PriorityActionButtons({
  actionKey,
  signature,
  onDone,
}: {
  actionKey: string;
  signature?: number;
  onDone: (action: "SNOOZE" | "DONE") => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (e: React.MouseEvent, action: "SNOOZE" | "DONE") => {
    // Les cartes sont des liens : on ne doit pas naviguer en cliquant sur un bouton.
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await actOnPriorityAction({ key: actionKey, action, signature });
      onDone(action);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action impossible.");
      setBusy(false);
    }
  };

  const base =
    "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition disabled:opacity-50";
  return (
    <div className="relative z-20 mt-3 flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={(e) => run(e, "SNOOZE")}
        title="Masquer cette alerte, elle reviendra automatiquement"
        className={`${base} border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}
      >
        <BellOff className="h-3.5 w-3.5" /> Reporter
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={(e) => run(e, "DONE")}
        title="Action traitée : ne plus afficher cette alerte"
        className={`${base} border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100`}
      >
        <CheckCheck className="h-3.5 w-3.5" /> Terminer
      </button>
      {error && <span className="text-[11px] font-semibold text-red-600">{error}</span>}
    </div>
  );
}
