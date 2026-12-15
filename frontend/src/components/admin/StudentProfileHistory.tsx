import { fetchStudentProfileHistory, type StudentProfileChange } from "@/lib/auth";
import { ChevronDown, History } from "lucide-react";
import { useEffect, useState } from "react";

const ROLE_LABEL: Record<string, string> = { ADMIN: "Admin", SALES: "Conseiller(ère)", RDV: "Gestionnaire de dossiers" };

const when = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

// Historique des modifications de la fiche (admin) : qui, quand, quel champ, avant → après.
export default function StudentProfileHistory({ studentId, refreshKey }: { studentId: string; refreshKey?: unknown }) {
  const [items, setItems] = useState<StudentProfileChange[] | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    fetchStudentProfileHistory(studentId).then(setItems).catch(() => setItems([]));
  }, [studentId, refreshKey]);

  if (!items) return null;
  return (
    <div className="rounded-2xl border border-line bg-slate-50/60">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left">
        <span className="flex items-center gap-2 text-xs font-bold text-dark">
          <History className="h-3.5 w-3.5 text-brand" aria-hidden /> Historique des modifications
          <span className="rounded-full bg-white px-1.5 py-0.5 text-[10px] font-bold text-muted">{items.length}</span>
        </span>
        <ChevronDown className={`h-4 w-4 text-muted transition ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div className="border-t border-line px-3 py-2">
          {!items.length ? (
            <p className="py-2 text-xs text-muted">Aucune modification par l'équipe pour l'instant.</p>
          ) : (
            <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {items.map((item) => (
                <li key={item.id} className="text-xs">
                  <p className="font-semibold text-dark">{item.field}</p>
                  <p className="text-mid">
                    <span className="text-muted line-through decoration-slate-300">{item.oldValue || "vide"}</span>
                    <span className="mx-1 text-muted">→</span>
                    <span className="font-semibold">{item.newValue || "vide"}</span>
                  </p>
                  <p className="text-[10px] text-muted">
                    {when(item.changedAt)} · {item.changedByName || "Utilisateur supprimé"}{item.changedByRole ? ` (${ROLE_LABEL[item.changedByRole] || item.changedByRole})` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
