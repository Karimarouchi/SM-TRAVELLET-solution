import { CLOSURE_REASONS, type ClosureReason } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";
import { CheckCircle2, X } from "lucide-react";
import { useState } from "react";

// « Terminer la conversation » : le motif est obligatoire, il alimente les statistiques.
export default function WhatsAppCloseModal({ name, onClose, onConfirm }: { name: string; onClose: () => void; onConfirm: (reason: ClosureReason, followUpOn?: string) => Promise<void> }) {
  const [reason, setReason] = useState<ClosureReason | "">("");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  async function submit() {
    if (!reason) return setError("Choisissez le motif de fin.");
    if (reason === "LATER" && !date) return setError("Choisissez la date de rappel.");
    setBusy(true);
    setError("");
    try {
      await onConfirm(reason, reason === "LATER" ? date : undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action impossible.");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-3" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 font-display text-lg font-bold text-dark"><CheckCircle2 className="h-5 w-5 text-emerald-600" /> Terminer la conversation</h3>
            <p className="mt-1 text-xs text-muted">{name} : elle n'apparaîtra plus dans « En attente » ni dans les temps de réponse. Si le client pose une vraie question, elle se rouvre toute seule.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-muted hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </div>
        <p className="mt-4 text-[11px] font-bold uppercase tracking-wide text-slate-500">Pourquoi se termine-t-elle ?</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {CLOSURE_REASONS.filter((item) => item.manual).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setReason(item.id)}
              className={cn("flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition", reason === item.id ? "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500/20" : "border-line hover:border-emerald-300")}
            >
              <span className="text-lg leading-none" aria-hidden>{item.icon}</span>
              <span>
                <span className="block text-sm font-bold text-dark">{item.label}</span>
                <span className="block text-[11px] leading-snug text-muted">{item.hint}</span>
              </span>
            </button>
          ))}
        </div>
        {reason === "LATER" && (
          <label className="mt-3 block">
            <span className="text-[11px] font-bold text-slate-600">Rappeler le client le</span>
            <input type="date" min={tomorrow} value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-brand" />
            <span className="mt-1 block text-[11px] text-muted">Ce jour-là, la conversation revient dans votre liste avec une notification.</span>
          </label>
        )}
        {error && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-line px-4 py-2 text-sm font-semibold text-slate-600">Annuler</button>
          <button type="button" disabled={busy} onClick={submit} className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60">Terminer</button>
        </div>
      </div>
    </div>
  );
}
