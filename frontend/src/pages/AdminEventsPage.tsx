import { alertDialog } from "@/components/ui/dialog-host";
import { SkeletonStats } from "@/components/ui/skeleton";
import { fetchSiteTheme, saveSiteTheme, type SiteThemeItem } from "@/lib/auth";
import { SEASONAL_META, SeasonalOrnament, type SeasonalKey } from "@/lib/seasonalTheme";
import { VITRINE_URL } from "@/lib/site";
import { cn } from "@/lib/utils";
import { ArrowLeft, CalendarDays, CheckCircle2, ExternalLink, PartyPopper } from "lucide-react";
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
  // Derniers messages réellement enregistrés (pour éviter de sauvegarder un champ inchangé au blur).
  const savedMsg = useRef<Record<string, string>>({});

  const syncSaved = (list: SiteThemeItem[]) => {
    savedMsg.current = Object.fromEntries(list.map((t) => [t.key, t.message]));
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

  // Enregistre l'état d'un thème (activé + message) et rafraîchit la liste renvoyée par le serveur.
  const save = async (key: string, enabled: boolean, message: string) => {
    setSavingKey(key);
    try {
      const data = await saveSiteTheme({ themeKey: key, enabled, message });
      setThemes(data.themes);
      syncSaved(data.themes);
      flash(enabled ? "Thème activé ✓" : "Enregistré ✓");
    } catch (err) {
      void alertDialog(err instanceof Error ? err.message : "Erreur lors de l'enregistrement.", { tone: "danger" });
      load(); // on resynchronise en cas d'échec
    } finally {
      setSavingKey(null);
    }
  };

  // Édition locale du message (champ contrôlé) sans sauvegarder à chaque frappe.
  const setLocalMessage = (key: string, message: string) =>
    setThemes((prev) => prev.map((t) => (t.key === key ? { ...t, message } : t)));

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

                  {/* Interrupteur */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={th.enabled}
                    disabled={busy || !th.available}
                    onClick={() => save(th.key, !th.enabled, th.message)}
                    title={th.available ? (th.enabled ? "Désactiver" : "Activer") : "Bientôt disponible"}
                    className={cn("relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50", th.enabled ? "bg-emerald-500" : "bg-slate-300")}
                  >
                    <span className={cn("absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all", th.enabled ? "left-6" : "left-1")} />
                  </button>
                </div>

                {/* Aperçu bandeau + message */}
                <div className="mt-4 overflow-hidden rounded-xl" style={{ background: meta.bannerGradient }}>
                  <p className="truncate px-4 py-2 text-center text-[12px] font-bold text-white">
                    {th.message.trim() || th.defaultMessage}
                  </p>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <label className="text-[11px] font-bold text-muted">Message du bandeau</label>
                  <input
                    type="text"
                    value={th.message}
                    maxLength={200}
                    placeholder={th.defaultMessage}
                    onChange={(e) => setLocalMessage(th.key, e.target.value)}
                    onBlur={(e) => { if (e.target.value !== (savedMsg.current[th.key] ?? "")) save(th.key, th.enabled, e.target.value); }}
                    className="min-w-[220px] flex-1 rounded-xl border border-line bg-slate-50 px-3 py-2 text-sm text-dark outline-none transition focus:border-brand focus:bg-white"
                  />
                </div>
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
