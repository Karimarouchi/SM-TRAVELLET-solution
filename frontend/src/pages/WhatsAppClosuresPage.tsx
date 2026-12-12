import { FancySelect } from "@/components/ui/fancy-select";
import { SkeletonRows } from "@/components/ui/skeleton";
import { getSession } from "@/lib/auth";
import { CLOSURE_REASONS, closureReason, fetchWhatsAppClosures, type WhatsAppClosures } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";
import { ArrowLeft, CheckCheck, Search, ShieldAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

// Page « Terminées » de la messagerie WhatsApp : toutes les conversations terminées, avec le motif, qui les a
// terminées et quand. L'admin (et les managers) voient toute l'équipe et un contrôle par conseiller.
const dateTime = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default function WhatsAppClosuresPage() {
  const isAdmin = getSession()?.user.role === "ADMIN";
  const [params, setParams] = useSearchParams();
  const reason = params.get("motif") || "";
  const ownerId = params.get("conseiller") || "";
  const [search, setSearch] = useState("");
  const [data, setData] = useState<WhatsAppClosures | null>(null);
  const [error, setError] = useState("");
  // Résumé complet (sans filtre) pour garder les compteurs et la liste des conseillers stables.
  const [overview, setOverview] = useState<WhatsAppClosures | null>(null);

  useEffect(() => {
    fetchWhatsAppClosures().then(setOverview).catch(() => undefined);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchWhatsAppClosures({ reason, ownerId, search }).then((next) => { setData(next); setError(""); }).catch((err) => setError(err instanceof Error ? err.message : "Chargement impossible."));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [reason, ownerId, search]);

  const setFilter = (key: "motif" | "conseiller", value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };

  const owners = useMemo(() => (overview?.summary.byOwner || []).filter((o) => o.ownerId).map((o) => ({ value: o.ownerId as string, label: `${o.ownerName} (${o.total})` })), [overview]);
  const totalByReason = overview?.summary.byReason || {};

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
      <section className="rounded-[28px] bg-gradient-to-br from-emerald-700 via-emerald-600 to-teal-500 p-6 text-white shadow-[0_16px_40px_rgba(5,150,105,.25)] sm:p-8">
        <Link to="/whatsapp" className="inline-flex items-center gap-1.5 text-xs font-bold text-white/85 hover:text-white"><ArrowLeft className="h-3.5 w-3.5" /> Retour à la messagerie</Link>
        <h1 className="mt-3 flex items-center gap-2 font-display text-3xl font-extrabold"><CheckCheck className="h-7 w-7" /> Conversations terminées</h1>
        <p className="mt-2 max-w-2xl text-sm text-white/90">
          Chaque conversation terminée avec son motif. Elles ne comptent plus dans « En attente » ni dans les temps de réponse, et se rouvrent seules si le client pose une vraie question.
        </p>
      </section>

      {/* Résumé par motif : un clic filtre la liste */}
      <section className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {CLOSURE_REASONS.map((item) => {
          const on = reason === item.id;
          return (
            <button key={item.id} type="button" onClick={() => setFilter("motif", on ? "" : item.id)} className={cn("rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:border-emerald-300", on ? "border-emerald-500 ring-2 ring-emerald-500/20" : "border-line")}>
              <p className="text-xl" aria-hidden>{item.icon}</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-dark">{totalByReason[item.id] || 0}</p>
              <p className="text-xs font-bold text-slate-700">{item.label}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-muted">{item.hint}</p>
            </button>
          );
        })}
      </section>

      {/* Contrôle par conseiller (admin / managers) : repérer ceux qui terminent beaucoup de conversations */}
      {isAdmin && overview && overview.summary.byOwner.length > 0 && (
        <section className="mt-6 rounded-2xl border border-line bg-white p-5 shadow-sm">
          <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-dark"><ShieldAlert className="h-4 w-4 text-amber-600" /> Contrôle par conseiller</h2>
          <p className="mt-1 text-xs text-muted">Combien de conversations chaque conseiller a terminées, et pour quels motifs. Cliquez pour voir le détail.</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="text-[10px] uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-3">Conseiller</th><th className="py-2 pr-3">Total</th><th className="py-2 pr-3">À la main</th><th className="py-2">Motifs</th>
                </tr>
              </thead>
              <tbody>
                {overview.summary.byOwner.map((owner) => (
                  <tr key={owner.ownerId || "none"} className="border-t border-slate-100">
                    <td className="py-2.5 pr-3">
                      {owner.ownerId ? <button type="button" onClick={() => setFilter("conseiller", ownerId === owner.ownerId ? "" : owner.ownerId!)} className={cn("font-bold hover:text-brand", ownerId === owner.ownerId ? "text-brand" : "text-dark")}>{owner.ownerName}</button> : <span className="font-bold text-amber-700">{owner.ownerName}</span>}
                    </td>
                    <td className="py-2.5 pr-3 font-bold text-dark">{owner.total}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{owner.manual}</td>
                    <td className="py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {CLOSURE_REASONS.filter((r) => owner.reasons[r.id]).map((r) => (
                          <span key={r.id} className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold", r.tone)}>{r.icon} {r.label} · {owner.reasons[r.id]}</span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Filtres + liste détaillée */}
      <section className="mt-6 rounded-2xl border border-line bg-white p-5 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex items-center gap-2 self-end rounded-xl border border-line bg-white px-3 py-2.5">
            <Search className="h-4 w-4 text-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nom ou numéro" className="w-full bg-transparent text-sm outline-none" />
          </label>
          <div>
            <span className="mb-1.5 block text-[11px] font-bold text-slate-600">Motif</span>
            <FancySelect value={reason} onChange={(v) => setFilter("motif", v)} placeholder="Tous les motifs" options={[{ value: "", label: "Tous les motifs" }, ...CLOSURE_REASONS.map((r) => ({ value: r.id, label: `${r.icon} ${r.label}` }))]} />
          </div>
          {isAdmin && (
            <div>
              <span className="mb-1.5 block text-[11px] font-bold text-slate-600">Conseiller(ère) commercial(e)</span>
              <FancySelect value={ownerId} onChange={(v) => setFilter("conseiller", v)} placeholder="Tous les conseillers" options={[{ value: "", label: "Tous les conseillers" }, ...owners]} />
            </div>
          )}
        </div>

        {error && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>}
        {!data && !error && <SkeletonRows className="mt-4" />}
        {data && data.items.length === 0 && <p className="mt-6 rounded-xl border border-dashed border-line p-8 text-center text-sm text-muted">Aucune conversation terminée ne correspond.</p>}
        {data && data.items.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <p className="mb-2 text-xs font-semibold text-slate-500">{data.items.length} résultat{data.items.length > 1 ? "s" : ""}</p>
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead>
                <tr className="text-[10px] uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-3">Contact</th>{isAdmin && <th className="py-2 pr-3">Conseiller</th>}<th className="py-2 pr-3">Motif</th><th className="py-2 pr-3">Terminée par</th><th className="py-2 pr-3">Le</th><th className="py-2 pr-3">État</th><th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => {
                  const r = closureReason(item.reason);
                  return (
                    <tr key={item.id} className="border-t border-slate-100">
                      <td className="py-2.5 pr-3"><p className="font-bold text-dark">{item.name}</p><p className="text-[11px] text-muted">+{item.phone}</p></td>
                      {isAdmin && <td className="py-2.5 pr-3 text-slate-700">{item.ownerName || "—"}</td>}
                      <td className="py-2.5 pr-3">
                        <span className={cn("rounded-full border px-2.5 py-0.5 text-[11px] font-bold", r?.tone)}>{r?.icon} {r?.label}</span>
                        {item.followUpOn && <p className="mt-1 text-[11px] text-sky-700">Rappel le {new Date(`${item.followUpOn}T12:00:00`).toLocaleDateString("fr-FR")}</p>}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">{item.closedByName || "—"}</td>
                      <td className="py-2.5 pr-3 text-slate-600">{dateTime(item.closedAt)}</td>
                      <td className="py-2.5 pr-3">
                        {item.stillClosed ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Terminée</span> : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700" title={item.reopenedAt ? `Rouverte le ${dateTime(item.reopenedAt)}` : ""}>Rouverte</span>}
                      </td>
                      <td className="py-2.5 text-right"><Link to={`/whatsapp/${item.segment}?open=${item.contactId}`} className="font-bold text-brand hover:underline">Ouvrir →</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
