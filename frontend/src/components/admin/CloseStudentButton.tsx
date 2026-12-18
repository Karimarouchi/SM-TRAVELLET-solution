import { closeStudent } from "@/lib/auth";
import { Ban } from "lucide-react";
import { useState } from "react";

// Bouton « Clôturer » : l'étudiant sort complètement du processus (plus aucune
// liste ni pipeline), part à l'archive, et sa connexion est désactivée.
// Réversible depuis l'archive. Réservé au conseiller du dossier et à l'admin.
export default function CloseStudentButton({
  studentId,
  studentName,
  onClosed
}: {
  studentId: string;
  studentName: string;
  onClosed: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      await closeStudent(studentId, reason.trim());
      onClosed();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Clôture impossible.");
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-4 py-2 text-xs font-semibold text-white ring-1 ring-white/25 transition hover:bg-red-500 hover:ring-red-400"
      >
        <Ban className="h-3.5 w-3.5" aria-hidden /> Clôturer
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => !busy && setOpen(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5 text-dark shadow-xl" onClick={(e) => e.stopPropagation()}>
            <p className="font-display text-lg font-semibold text-dark">Clôturer {studentName} ?</p>
            <p className="mt-2 text-sm leading-relaxed text-mid">
              L'étudiant sort complètement du processus : il n'apparaît plus dans aucune liste ni dans le pipeline,
              sa connexion est désactivée, et il passe à l'archive. Vous pourrez le réactiver depuis l'archive.
            </p>
            <label className="mt-4 block text-sm font-semibold text-dark">
              Motif (facultatif)
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                maxLength={500}
                placeholder="Ex. abandon, doublon, parti ailleurs…"
                className="mt-1 w-full rounded-xl border border-line bg-slate-50 px-3 py-2 text-sm font-normal outline-none focus:border-brand"
              />
            </label>
            {error && <p className="mt-2 text-xs font-semibold text-red-600">{error}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setOpen(false)} className="rounded-xl border border-line bg-white px-4 py-2 text-xs font-semibold text-mid hover:border-brand hover:text-brand">
                Annuler
              </button>
              <button type="button" disabled={busy} onClick={confirm} className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50">
                <Ban className="h-3.5 w-3.5" aria-hidden /> {busy ? "Clôture…" : "Clôturer l'étudiant"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
