import { createManager, deleteManager, fetchManagers, resetManagerPassword, setManagerActive, setManagerPages, type ManagerAccount } from "@/lib/auth";
import { MANAGER_PAGES } from "@/lib/managerAccess";
import { cn } from "@/lib/utils";
import { Ban, KeyRound, Plus, ShieldCheck, Trash2, Unlock } from "lucide-react";
import { useEffect, useState } from "react";

// Onglet « Managers » (admin seulement) : créer un manager, cocher les pages qu'il voit, le bloquer.
function PageChecks({ value, onChange, disabled }: { value: string[]; onChange: (next: string[]) => void; disabled?: boolean }) {
  return (
    <div className="space-y-3">
      {[MANAGER_PAGES.filter((p) => !p.group), MANAGER_PAGES.filter((p) => p.group === "rh")].map((list, index) => (
        <div key={index}>
          {index === 1 && <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-orange-600">Espace RH : une case par page</p>}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {list.map((page) => {
              const on = value.includes(page.id);
              return (
                <label
                  key={page.id}
                  className={cn(
                    "flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition",
                    on ? "border-brand bg-brand/5" : "border-line bg-white hover:border-brand/40",
                    disabled && "cursor-wait opacity-60"
                  )}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-[var(--brand,#6d28d9)]"
                    checked={on}
                    disabled={disabled}
                    onChange={() => onChange(on ? value.filter((p) => p !== page.id) : [...value, page.id])}
                  />
                  <span>
                    <span className="block text-sm font-bold text-slate-900">{page.label}</span>
                    <span className="block text-[11px] leading-snug text-slate-500">{page.hint}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function ManagersSection() {
  const [managers, setManagers] = useState<ManagerAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ prenom: "", nom: "", email: "", password: "", pages: ["dashboard"] as string[] });
  const [passwordFor, setPasswordFor] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");

  const load = () =>
    fetchManagers()
      .then((data) => { setManagers(data.managers); setError(""); })
      .catch((err) => setError(err instanceof Error ? err.message : "Impossible de charger les managers."))
      .finally(() => setLoading(false));
  useEffect(() => { load(); }, []);

  async function run(id: string, action: () => Promise<unknown>, done: string) {
    setBusy(id);
    setError("");
    try {
      await action();
      setNotice(done);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action impossible.");
    } finally {
      setBusy(null);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy("new");
    setError("");
    try {
      await createManager(form);
      setNotice("Compte manager créé. Il devra changer son mot de passe à la première connexion.");
      setForm({ prenom: "", nom: "", email: "", password: "", pages: ["dashboard"] });
      setCreating(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Création impossible.");
    } finally {
      setBusy(null);
    }
  }

  const inputClass = "w-full rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none focus:border-brand";

  return (
    <section className="mt-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm text-slate-600">
          Un manager voit tout comme l'administrateur, mais <strong>seulement les pages que vous cochez</strong>. Une page décochée disparaît de son menu et
          son accès est refusé côté serveur. Seul l'administrateur gère ces comptes.
        </p>
        <button type="button" onClick={() => setCreating((v) => !v)} className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white transition hover:opacity-90">
          <Plus className="h-4 w-4" /> Nouveau manager
        </button>
      </div>

      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">{notice}</p>}

      {creating && (
        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-line bg-white p-5 shadow-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <input className={inputClass} placeholder="Prénom" value={form.prenom} onChange={(e) => setForm({ ...form, prenom: e.target.value })} required />
            <input className={inputClass} placeholder="Nom" value={form.nom} onChange={(e) => setForm({ ...form, nom: e.target.value })} required />
            <input className={inputClass} type="email" placeholder="E-mail de connexion" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            <input className={inputClass} type="text" placeholder="Mot de passe provisoire (8 caractères min.)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} minLength={8} required />
          </div>
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Pages accessibles</p>
            <PageChecks value={form.pages} onChange={(pages) => setForm({ ...form, pages })} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreating(false)} className="rounded-xl border border-line px-4 py-2 text-xs font-bold text-slate-600">Annuler</button>
            <button type="submit" disabled={busy === "new"} className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white disabled:opacity-60">Créer le compte</button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Chargement…</p>
      ) : managers.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line bg-white px-4 py-8 text-center text-sm text-slate-500">Aucun manager pour l'instant.</p>
      ) : (
        managers.map((manager) => (
          <article key={manager.id} className="rounded-2xl border border-line bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-brand/10 text-brand"><ShieldCheck className="h-5 w-5" /></span>
                <div>
                  <p className="font-display text-base font-extrabold text-slate-900">
                    {manager.prenom} {manager.nom}
                    {!manager.isActive && <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-600">Bloqué</span>}
                  </p>
                  <p className="text-xs text-slate-500">{manager.email}{manager.lastLoginAt ? ` · dernière connexion ${new Date(manager.lastLoginAt).toLocaleDateString("fr-FR")}` : " · jamais connecté"}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy === manager.id} onClick={() => { setPasswordFor(passwordFor === manager.id ? null : manager.id); setNewPassword(""); }} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-brand/40">
                  <KeyRound className="h-3.5 w-3.5" /> Mot de passe
                </button>
                <button
                  type="button"
                  disabled={busy === manager.id}
                  onClick={() => run(manager.id, () => setManagerActive(manager.id, !manager.isActive), manager.isActive ? "Compte bloqué : il est déconnecté." : "Compte débloqué.")}
                  className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold", manager.isActive ? "bg-amber-50 text-amber-700 hover:bg-amber-100" : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100")}
                >
                  {manager.isActive ? <><Ban className="h-3.5 w-3.5" /> Bloquer</> : <><Unlock className="h-3.5 w-3.5" /> Débloquer</>}
                </button>
                <button
                  type="button"
                  disabled={busy === manager.id}
                  onClick={() => { if (window.confirm(`Supprimer définitivement le compte de ${manager.prenom} ${manager.nom} ?`)) run(manager.id, () => deleteManager(manager.id), "Compte supprimé."); }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-100"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Supprimer
                </button>
              </div>
            </div>

            {passwordFor === manager.id && (
              <form
                className="mt-4 flex flex-wrap gap-2"
                onSubmit={(e) => { e.preventDefault(); run(manager.id, () => resetManagerPassword(manager.id, newPassword), "Mot de passe changé : le manager devra le modifier à sa prochaine connexion.").then(() => setPasswordFor(null)); }}
              >
                <input className={cn(inputClass, "max-w-xs")} type="text" placeholder="Nouveau mot de passe (8 caractères min.)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={8} required />
                <button type="submit" className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white">Enregistrer</button>
              </form>
            )}

            <div className="mt-4">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Pages accessibles (enregistré à chaque case cochée)</p>
              <PageChecks value={manager.pages} disabled={busy === manager.id} onChange={(pages) => run(manager.id, () => setManagerPages(manager.id, pages), "Pages mises à jour.")} />
            </div>
          </article>
        ))
      )}
    </section>
  );
}
