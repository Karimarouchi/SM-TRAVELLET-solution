import { resumeStudentHold, setStudentHold, type StudentHoldState } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { CalendarClock, PauseCircle, Pencil, PlayCircle, X } from "lucide-react";
import { useEffect, useState } from "react";

// « En attente » : tout le dossier de l'étudiant est en pause jusqu'à une date (ex. accepté, visa dans 4 mois).
// Conseiller, Gestionnaire de dossiers et admin peuvent mettre en attente, changer la date ou reprendre tout de suite.
// À la date, le dossier revient tout seul à son étape et toute l'équipe est prévenue.

function frDay(ymd: string) {
  return new Date(`${ymd}T12:00:00`).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
}

function ymd(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default function StudentHoldCard({ studentId, state, onChanged }: { studentId: string; state: StudentHoldState | null; onChanged: (next: StudentHoldState) => void }) {
  const { t } = useLanguage();
  const active = state?.active || null;
  const [editing, setEditing] = useState(false);
  const [untilOn, setUntilOn] = useState(active?.untilOn || "");
  const [reason, setReason] = useState(active?.reason || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setUntilOn(active?.untilOn || "");
    setReason(active?.reason || "");
  }, [active?.untilOn, active?.reason]);

  const tomorrow = ymd(new Date(Date.now() + 24 * 3600 * 1000));
  const max = (() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 24);
    return ymd(d);
  })();

  const run = async (action: () => Promise<StudentHoldState>) => {
    setBusy(true);
    setError("");
    try {
      onChanged(await action());
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Action impossible.", "Unable to do that."));
    } finally {
      setBusy(false);
    }
  };

  const submit = () => run(() => setStudentHold(studentId, { untilOn, reason }));
  const resume = () => {
    if (!window.confirm(t("Reprendre le dossier maintenant ? Il revient tout de suite à son étape.", "Resume the file now? It goes straight back to its stage."))) return;
    run(() => resumeStudentHold(studentId));
  };

  const form = (
    <div className="mt-4 space-y-3 rounded-2xl border border-line bg-white p-4">
      <div className="grid gap-3 sm:grid-cols-[200px_minmax(0,1fr)]">
        <label className="block">
          <span className="mb-1 block text-[11px] font-bold text-mid">{t("Reprise le", "Resume on")}</span>
          <input type="date" min={tomorrow} max={max} value={untilOn} onChange={(e) => setUntilOn(e.target.value)} className="w-full rounded-lg border border-line bg-slate-50 px-3 py-2 text-sm" />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-bold text-mid">{t("Motif (interne, jamais montré à l'étudiant)", "Reason (internal, never shown to the student)")}</span>
          <input type="text" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("Ex. : accepté, dépôt du visa possible dans 4 mois", "E.g. accepted, visa can be filed in 4 months")} className="w-full rounded-lg border border-line bg-slate-50 px-3 py-2 text-sm" />
        </label>
      </div>
      <p className="text-[11px] text-muted">
        {t(
          "Pendant l'attente, plus aucune action ni alerte n'est créée pour cet étudiant. À la date, il revient tout seul à son étape ; l'admin, le conseiller, le Gestionnaire de dossiers et l'étudiant sont prévenus (rappel à l'équipe 7 jours avant).",
          "While on hold, no action or alert is created for this student. On the date, the file goes back to its stage on its own; admin, advisor, file manager and student are notified (team reminder 7 days before)."
        )}
      </p>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => { setEditing(false); setError(""); setUntilOn(active?.untilOn || ""); setReason(active?.reason || ""); }} className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-xs font-bold text-mid transition hover:bg-slate-50">
          <X className="h-3.5 w-3.5" /> {t("Annuler", "Cancel")}
        </button>
        <button type="button" disabled={busy || !untilOn || reason.trim().length < 3} onClick={submit} className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
          <PauseCircle className="h-3.5 w-3.5" /> {busy ? "…" : active ? t("Enregistrer", "Save") : t("Mettre en attente", "Put on hold")}
        </button>
      </div>
    </div>
  );

  if (!active) {
    return (
      <section id="hold" className="scroll-mt-24 rounded-[24px] border border-line bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-dark">
              <PauseCircle className="h-5 w-5 text-stone-500" aria-hidden /> {t("Mettre le dossier en attente", "Put the file on hold")}
            </h2>
            <p className="mt-1 text-xs text-muted">{t("Le dossier doit reprendre plus tard (ex. visa dans 4 mois) ? Mettez-le en pause jusqu'à une date.", "Does the file resume later (e.g. visa in 4 months)? Pause it until a date.")}</p>
          </div>
          {!editing && (
            <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-stone-50 px-4 py-2 text-xs font-bold text-stone-700 transition hover:bg-stone-100">
              <PauseCircle className="h-3.5 w-3.5" /> {t("Mettre en attente", "Put on hold")}
            </button>
          )}
        </div>
        {editing && form}
      </section>
    );
  }

  return (
    <section id="hold" className="scroll-mt-24 rounded-[24px] border border-stone-300 bg-stone-50 p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-dark">
            <PauseCircle className="h-5 w-5 text-stone-600" aria-hidden /> {t("Dossier en attente", "File on hold")}
          </h2>
          <p className="mt-2 flex items-center gap-1.5 text-sm font-bold text-stone-800">
            <CalendarClock className="h-4 w-4" aria-hidden /> {t("Reprise le", "Resumes on")} {frDay(active.untilOn)}
          </p>
          <p className="mt-1 text-xs text-mid">{t("Motif", "Reason")} : {active.reason}</p>
          {active.createdByName && (
            <p className="mt-1 text-[11px] text-muted">
              {t("Mis en attente par", "Put on hold by")} {active.createdByName} · {new Date(active.createdAt).toLocaleDateString("fr-FR")}
            </p>
          )}
        </div>
        {!editing && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-xs font-bold text-mid transition hover:bg-slate-50">
              <Pencil className="h-3.5 w-3.5" /> {t("Modifier", "Edit")}
            </button>
            <button type="button" disabled={busy} onClick={resume} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50">
              <PlayCircle className="h-3.5 w-3.5" /> {t("Reprendre maintenant", "Resume now")}
            </button>
          </div>
        )}
      </div>
      {!editing && error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}
      {editing && form}
    </section>
  );
}
