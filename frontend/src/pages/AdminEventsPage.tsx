import { alertDialog } from "@/components/ui/dialog-host";
import { SkeletonStats } from "@/components/ui/skeleton";
import { fetchSiteTheme, saveSiteTheme, type SiteThemeItem } from "@/lib/auth";
import { SEASONAL_META, SeasonalOrnament, getSeasonPreview, setSeasonPreview, type SeasonalKey } from "@/lib/seasonalTheme";
import { VITRINE_URL } from "@/lib/site";
import { cn } from "@/lib/utils";
import { ArrowLeft, CalendarDays, CheckCircle2, ExternalLink, Eye, EyeOff, PartyPopper } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

const SEASONAL_KEYS: SeasonalKey[] = ["fin-annee", "ramadan", "aid-fitr", "aid-kebir", "rentree"];
const isSeasonalKey = (k: string): k is SeasonalKey => (SEASONAL_KEYS as string[]).includes(k);

// "2026-12-20" → "20/12/2026"
function frDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export default function AdminEventsPage() {
  const navigate = useNavigate();
  const [themes, setThemes] = useState<SiteThemeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [savingKey, setSavingKey] = useState<string | null>(null);
  // Snapshot des valeurs réellement enregistrées (pour détecter les changements non sauvegardés).
  const saved = useRef<Record<string, SiteThemeItem>>({});

  const syncSaved = (list: SiteThemeItem[]) => {
    saved.current = Object.fromEntries(list.map((t) => [t.key, t]));
  };

  const load = async () => {
    setLoading(true);
    try {
      const data = await fetchSiteTheme();
      setThemes(data.themes);
      syncSaved(data.themes);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger les thèmes.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const flash = (msg: string) => { setSuccess(msg); window.setTimeout(() => setSuccess(""), 3500); };

  // Enregistre un thème (activé + message + date de référence) et rafraîchit la liste du serveur.
  const doSave = async (key: string, vals: { enabled: boolean; message: string; anchorStart: string | null; anchorEnd: string | null }, okMsg: string) => {
    setSavingKey(key);
    try {
      const data = await saveSiteTheme({ themeKey: key, ...vals });
      setThemes(data.themes);
      syncSaved(data.themes);
      flash(okMsg);
    } catch (err) {
      void alertDialog(err instanceof Error ? err.message : "Erreur lors de l'enregistrement.", { tone: "danger" });
      load(); // resynchronisation en cas d'échec
    } finally {
      setSavingKey(null);
    }
  };

  // La date de référence n'est envoyée que si elle est personnalisée ou modifiée (sinon on garde celle du code).
  const anchorsDirty = (it: SiteThemeItem) => {
    const s = saved.current[it.key];
    return !s || it.anchorStart !== s.anchorStart || it.anchorEnd !== s.anchorEnd;
  };
  const anchorPayload = (it: SiteThemeItem) =>
    (it.customAnchor || anchorsDirty(it))
      ? { anchorStart: it.anchorStart, anchorEnd: it.anchorEnd }
      : { anchorStart: null, anchorEnd: null };

  const toggle = (it: SiteThemeItem) =>
    doSave(it.key, { enabled: !it.enabled, message: it.message, ...anchorPayload(it) }, !it.enabled ? "Thème activé ✓" : "Thème désactivé ✓");
  const saveEdits = (it: SiteThemeItem) =>
    doSave(it.key, { enabled: it.enabled, message: it.message, ...anchorPayload(it) }, "Enregistré ✓");
  const resetAnchor = (it: SiteThemeItem) =>
    doSave(it.key, { enabled: it.enabled, message: it.message, anchorStart: null, anchorEnd: null }, "Date réinitialisée ✓");

  const dirty = (it: SiteThemeItem) => {
    const s = saved.current[it.key];
    return !s || it.message !== s.message || it.anchorStart !== s.anchorStart || it.anchorEnd !== s.anchorEnd;
  };

  // Édition locale (champs contrôlés) sans sauvegarder à chaque frappe.
  const setField = (key: string, patch: Partial<SiteThemeItem>) =>
    setThemes((prev) => prev.map((t) => (t.key === key ? { ...t, ...patch } : t)));

  // Aperçu : force l'affichage d'un thème tout de suite (sans attendre sa date), partout dans le CRM.
  // On recharge la page pour que l'ornement du logo + l'effet animé se montent avec le thème choisi.
  const previewKey = getSeasonPreview();
  const startPreview = (key: SeasonalKey) => { setSeasonPreview(key); window.location.reload(); };
  const stopPreview = () => { setSeasonPreview(null); window.location.reload(); };

  return (
    <main className="mx-auto max-w-[1000px] px-4 pb-16 sm:px-6">
      {/* Hero */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#1a0533] via-brand to-violet-600 p-6 sm:p-8 text-white shadow-[0_24px_60px_rgba(109,40,217,.30)]">
        <span className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-white/5 blur-3xl" />
        <span className="pointer-events-none absolute -bottom-8 left-16 h-40 w-40 rounded-full bg-fuchsia-400/10 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <button
              type="button"
              onClick={() => navigate("/admin")}
              className="mb-3 inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold backdrop-blur transition hover:bg-white/20"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Dashboard
            </button>
            <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold leading-tight sm:text-3xl">
              <PartyPopper className="h-7 w-7" /> Événements de la vitrine
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-white/80">
              Décorations de saison qui reviennent <strong>chaque année automatiquement</strong>. Les dates sont calculées
              dans le code (Ramadan et Aïd avancent d'environ 11 jours par an) : vous n'avez qu'à activer ou désactiver.
            </p>
          </div>
          <a
            href={VITRINE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-2xl bg-white/10 px-4 py-2.5 text-sm font-bold backdrop-blur transition hover:bg-white/20"
          >
            <ExternalLink className="h-4 w-4" /> Voir la vitrine
          </a>
        </div>
      </div>

      {error && <div className="mt-4 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-600">{error}</div>}
      {success && (
        <div className="mt-4 flex items-center gap-2 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {success}
        </div>
      )}

      {previewKey && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <span className="flex items-center gap-2">
            <Eye className="h-4 w-4 shrink-0" />
            Mode aperçu activé : <strong>{SEASONAL_META[previewKey]?.label ?? previewKey}</strong> s'affiche partout (logo + animation), même hors période.
          </span>
          <button
            type="button"
            onClick={stopPreview}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-bold text-white shadow transition hover:bg-amber-700"
          >
            <EyeOff className="h-3.5 w-3.5" /> Arrêter l'aperçu
          </button>
        </div>
      )}

      {loading ? (
        <SkeletonStats className="mt-6" />
      ) : (
        <div className="mt-6 space-y-4">
          {themes.map((th) => {
            const key: SeasonalKey = isSeasonalKey(th.key) ? th.key : "fin-annee";
            const meta = SEASONAL_META[key];
            const active = Boolean(th.window?.activeNow);
            const busy = savingKey === th.key;
            return (
              <div key={th.key} className={cn("rounded-3xl border bg-white p-5 shadow-sm transition", active ? "border-emerald-300 ring-1 ring-emerald-200" : "border-line")}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-3">
                    {/* Pastille logo + ornement du thème */}
                    <div className="relative flex h-12 w-14 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-[9px] font-bold text-white/80">
                      <SeasonalOrnament themeKey={key} size={22} className="left-[-6px] top-[-12px]" />
                      Logo
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-bold text-dark">{th.label}</h3>
                        {active && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Affiché maintenant
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted">{th.recurrence}</p>
                      {th.window && (
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-mid">
                          <CalendarDays className="h-3.5 w-3.5 text-muted" />
                          {active ? "En cours : " : "Prochaine : "}
                          <strong className="text-dark">du {frDate(th.window.start)} au {frDate(th.window.end)}</strong>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Aperçu + Interrupteur */}
                  <div className="flex shrink-0 items-center gap-3">
                    <button
                      type="button"
                      onClick={() => (previewKey === key ? stopPreview() : startPreview(key))}
                      title={previewKey === key ? "Arrêter l'aperçu" : "Voir ce thème tout de suite (logo + animation)"}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition",
                        previewKey === key
                          ? "bg-amber-100 text-amber-700 hover:bg-amber-200"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      )}
                    >
                      {previewKey === key ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      {previewKey === key ? "Aperçu actif" : "Aperçu"}
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={th.enabled}
                      disabled={busy || !th.available}
                      onClick={() => toggle(th)}
                      title={th.available ? (th.enabled ? "Désactiver" : "Activer") : "Bientôt disponible"}
                      className={cn("relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50", th.enabled ? "bg-emerald-500" : "bg-slate-300")}
                    >
                      <span className={cn("absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all", th.enabled ? "left-6" : "left-1")} />
                    </button>
                  </div>
                </div>

                {/* Aperçu bandeau */}
                <div className="mt-4 overflow-hidden rounded-xl" style={{ background: meta.bannerGradient }}>
                  <p className="truncate px-4 py-2 text-center text-[12px] font-bold text-white">
                    {th.message.trim() || th.defaultMessage}
                  </p>
                </div>

                {/* Date de référence (modifiable) + message */}
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <span className="mb-1 block text-[11px] font-bold text-muted">Date de référence · début</span>
                    <input
                      type="date"
                      value={th.anchorStart}
                      onChange={(e) => setField(th.key, { anchorStart: e.target.value })}
                      className="w-full rounded-xl border border-line bg-slate-50 px-3 py-2 text-sm text-dark outline-none transition focus:border-brand focus:bg-white"
                    />
                  </div>
                  <div>
                    <span className="mb-1 block text-[11px] font-bold text-muted">Date de référence · fin</span>
                    <input
                      type="date"
                      value={th.anchorEnd}
                      min={th.anchorStart || undefined}
                      onChange={(e) => setField(th.key, { anchorEnd: e.target.value })}
                      className="w-full rounded-xl border border-line bg-slate-50 px-3 py-2 text-sm text-dark outline-none transition focus:border-brand focus:bg-white"
                    />
                  </div>
                </div>
                <p className="mt-1.5 text-[11px] text-muted">
                  {th.recurrenceType === "hijri"
                    ? "Fête lunaire : la récurrence (~11 j plus tôt chaque année) repart de cette date. Corrigez-la si besoin."
                    : "Dates fixes : le thème revient chaque année à ces jour/mois (l'année saisie n'a pas d'importance)."}
                  {th.customAnchor && (
                    <> · <button type="button" onClick={() => resetAnchor(th)} className="font-bold text-brand hover:underline">Réinitialiser la date</button></>
                  )}
                </p>

                <div className="mt-3">
                  <label className="mb-1 block text-[11px] font-bold text-muted">Message du bandeau</label>
                  <input
                    type="text"
                    value={th.message}
                    maxLength={200}
                    placeholder={th.defaultMessage}
                    onChange={(e) => setField(th.key, { message: e.target.value })}
                    className="w-full rounded-xl border border-line bg-slate-50 px-3 py-2 text-sm text-dark outline-none transition focus:border-brand focus:bg-white"
                  />
                </div>

                {dirty(th) && (
                  <div className="mt-3 flex items-center justify-end gap-2">
                    <button type="button" onClick={() => load()} className="rounded-xl px-3 py-2 text-xs font-bold text-muted transition hover:text-dark">Annuler</button>
                    <button
                      type="button"
                      onClick={() => saveEdits(th)}
                      disabled={busy}
                      className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white shadow transition hover:bg-brand-dark disabled:opacity-50"
                    >
                      {busy ? "Enregistrement…" : "Enregistrer"}
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          <p className="rounded-2xl border border-line bg-slate-50/60 px-4 py-3 text-xs leading-relaxed text-muted">
            Le logo décoré apparaît aussi sur les pages <strong>connexion / inscription</strong> et dans l'<strong>espace étudiant</strong>.
            Si plusieurs thèmes se chevauchent (ex. Ramadan puis Aïd), c'est celui qui vient de commencer qui s'affiche.
          </p>
        </div>
      )}
    </main>
  );
}
