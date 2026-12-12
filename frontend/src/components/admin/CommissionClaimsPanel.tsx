import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Flag } from "lucide-react";
import { fetchAdminCommissionClaims, resolveCommissionClaim, type CommissionClaim } from "@/lib/auth";
import { alertDialog } from "@/components/ui/dialog-host";
import { cn } from "@/lib/utils";

const ROLE_LABEL = { SALES: "Conseiller(ère) commercial(e)", RDV: "Gestionnaire de dossiers" } as const;

// Finance → Commissions : réclamations envoyées par les conseillers et les gestionnaires.
export default function CommissionClaimsPanel() {
  const [params] = useSearchParams();
  const focusId = params.get("claim");
  const [claims, setClaims] = useState<CommissionClaim[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);

  const load = () => fetchAdminCommissionClaims().then(setClaims).catch(() => setClaims([]));
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!focusId || !claims) return;
    window.setTimeout(() => document.getElementById(`claim-${focusId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 200);
  }, [focusId, claims]);

  if (!claims) return null;
  const open = claims.filter((c) => c.status === "OPEN");
  const done = claims.filter((c) => c.status !== "OPEN");
  if (!open.length && !done.length) return null;

  const answer = async (claim: CommissionClaim, status: "RESOLVED" | "REJECTED") => {
    setBusy(claim.id);
    try {
      await resolveCommissionClaim(claim.id, { status, note: notes[claim.id] });
      await load();
    } catch (err) {
      void alertDialog(err instanceof Error ? err.message : "Action impossible.", { tone: "danger" });
    } finally {
      setBusy(null);
    }
  };

  const card = (claim: CommissionClaim) => (
    <li key={claim.id} id={`claim-${claim.id}`} className={cn("rounded-xl border bg-white p-4", claim.id === focusId ? "border-brand ring-2 ring-brand/30" : "border-line")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-dark">
          <Link to={`/admin/equipe/${claim.userId}`} className="hover:text-brand hover:underline">{claim.userName}</Link>
          <span className="font-normal text-muted"> · {claim.role ? ROLE_LABEL[claim.role] : ""}</span>
        </p>
        <span className="text-xs text-muted">{new Date(claim.createdAt).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
      </div>
      <p className="mt-1 text-sm text-mid">
        Étudiant : <strong className="text-dark">{claim.studentName || "—"}</strong>{claim.stageLabel ? ` · ${claim.stageLabel}` : ""}
      </p>
      <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-dark">{claim.message}</p>
      {claim.earnings && (
        <div className="mt-2 text-xs text-muted">
          <p className="font-semibold">Commissions déjà enregistrées pour cet étudiant :</p>
          {claim.earnings.length ? (
            <ul className="mt-1 space-y-0.5">
              {claim.earnings.map((e) => (
                <li key={e.id}>{e.stageLabel} · {e.amountDinar.toFixed(2)} DT · {new Date(e.earnedAt).toLocaleDateString("fr-FR")} · {e.paid ? "payée" : "à verser"}</li>
              ))}
            </ul>
          ) : <p className="mt-1 text-red-600">Aucune — la commission n'a pas été créée.</p>}
        </div>
      )}
      {claim.status === "OPEN" ? (
        <div className="mt-3 space-y-2">
          <input value={notes[claim.id] || ""} onChange={(e) => setNotes((n) => ({ ...n, [claim.id]: e.target.value }))} placeholder="Réponse à l'employé (obligatoire pour refuser)" className="w-full rounded-lg border border-line bg-slate-50 px-3 py-2 text-sm" />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy === claim.id} onClick={() => void answer(claim, "RESOLVED")} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60">Marquer comme traitée</button>
            <button type="button" disabled={busy === claim.id || !(notes[claim.id] || "").trim()} onClick={() => void answer(claim, "REJECTED")} className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50 disabled:opacity-50">Refuser</button>
            <Link to={`/admin/equipe/${claim.userId}`} className="rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-bold text-dark hover:border-brand hover:text-brand">Voir ses commissions</Link>
          </div>
        </div>
      ) : (
        <p className={cn("mt-2 text-xs font-bold", claim.status === "RESOLVED" ? "text-emerald-700" : "text-red-600")}>
          {claim.status === "RESOLVED" ? "Traitée" : "Refusée"}{claim.adminNote ? ` · ${claim.adminNote}` : ""}
        </p>
      )}
    </li>
  );

  return (
    <section className="mt-6 rounded-[22px] border border-amber-200 bg-amber-50/50 p-5">
      <h2 className="flex items-center gap-2 font-display text-lg font-bold text-dark">
        <Flag className="h-5 w-5 text-amber-600" aria-hidden /> Réclamations de commission
        {open.length > 0 && <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs font-extrabold text-white">{open.length}</span>}
      </h2>
      {open.length === 0 && <p className="mt-2 text-sm text-muted">Aucune réclamation en attente.</p>}
      <ul className="mt-3 space-y-3">{open.map(card)}</ul>
      {done.length > 0 && (
        <div className="mt-4">
          <button type="button" onClick={() => setShowDone((v) => !v)} className="text-xs font-bold text-brand hover:underline">{showDone ? "Masquer" : "Voir"} les réclamations traitées ({done.length})</button>
          {showDone && <ul className="mt-3 space-y-3">{done.map(card)}</ul>}
        </div>
      )}
    </section>
  );
}
