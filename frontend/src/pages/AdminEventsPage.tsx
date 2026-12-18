import { alertDialog } from "@/components/ui/dialog-host";
import { FancySelect } from "@/components/ui/fancy-select";
import { SkeletonStats } from "@/components/ui/skeleton";
import { fetchSiteTheme, saveSiteTheme, type SiteThemeConfig } from "@/lib/auth";
import { SEASONAL_META, SeasonalOrnament, type SeasonalKey } from "@/lib/seasonalTheme";
import { VITRINE_URL } from "@/lib/site";
import { cn } from "@/lib/utils";
import { ArrowLeft, CalendarDays, CheckCircle2, ExternalLink, PartyPopper, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

const SEASONAL_KEYS: SeasonalKey[] = ["fin-annee", "ramadan", "rentree"];
const isSeasonalKey = (k: string): k is SeasonalKey => (SEASONAL_KEYS as string[]).includes(k);

// Petites particules décoratives de l'aperçu, selon l'effet du thème.
function previewParticle(effect: "snow" | "stars" | "confetti") {
  if (effect === "snow") return "❄";
  if (effect === "stars") return "✦";
  return "▪";
}

// Aperçu du thème sélectionné (bandeau + logo décoré) tel qu'il apparaîtra en haut de la vitrine.
function ThemePreview({ themeKey, message, active }: { themeKey: string; message: string; active: boolean }) {
  const key: SeasonalKey = isSeasonalKey(themeKey) ? themeKey : "fin-annee";
  const meta = SEASONAL_META[key];
  const particle = previewParticle(meta.effect);
  const particleTone = meta.effect === "snow" ? "text-white/45" : meta.effect === "stars" ? "text-amber-200/70" : "text-sky-300/60";
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-slate-900">
      <div className="relative flex items-center justify-center gap-2 px-4 py-2.5 text-center text-[13px] font-bold text-white" style={{ background: meta.bannerGradient }}>
        <span className="shrink-0 opacity-90">{particle}</span>
        <span className="line-clamp-1">{message || meta.label}</span>
        <span className="shrink-0 opacity-90">{particle}</span>
      </div>
      <div className="relative flex h-24 items-center gap-3 px-5">
        {[12, 34, 56, 78, 90].map((left, i) => (
          <span key={i} className={cn("absolute text-sm", particleTone)} style={{ left: `${left}%`, top: `${(i % 3) * 28 + 8}%` }}>{particle}</span>
        ))}
        <div className="relative flex h-10 w-12 items-center justify-center rounded-xl bg-white/10 text-[10px] font-bold text-white/90">
          <SeasonalOrnament themeKey={key} size={20} className="left-[-6px] top-[-11px]" />
          Logo
        </div>
        <div className="flex gap-3 text-[11px] font-semibold text-white/70">
          <span>Accueil</span><span>Programmes</span><span>Avis</span><span>Contact</span>
        </div>
      </div>
      <p className={cn("px-4 py-1.5 text-center text-[11px] font-semibold", active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>
        {active ? "Visible en ce moment sur la vitrine" : "Masqué pour l'instant (hors période ou désactivé)"}
      </p>
    </div>
  );
}

export default function AdminEventsPage() {
  const navigate = useNavigate();
  const [cfg, setCfg] = useState<SiteThemeConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Champs éditables
  const [themeKey, setThemeKey] = useState("fin-annee");
  const [enabled, setEnabled] = useState(false);
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [message, setMessage] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const data = await fetchSiteTheme();
      setCfg(data);
      setThemeKey(data.themeKey);
      setEnabled(data.enabled);
      setStartsOn(data.startsOn || "");
      setEndsOn(data.endsOn || "");
      setMessage(data.message || "");
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger la configuration.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const themes = cfg?.themes || [];
  const current = themes.find((t) => t.key === themeKey);
  const defaultMessage = current?.defaultMessage || "";

  // Aperçu « actif » calculé en direct pendant l'édition (même règle que le serveur).
  const activePreview = useMemo(() => {
    if (!enabled || !current?.available) return false;
    const today = new Date().toISOString().slice(0, 10);
    if (startsOn && today < startsOn) return false;
    if (endsOn && today > endsOn) return false;
    return true;
  }, [enabled, current, startsOn, endsOn]);

  const dirty = cfg
    ? themeKey !== cfg.themeKey || enabled !== cfg.enabled || (startsOn || "") !== (cfg.startsOn || "") || (endsOn || "") !== (cfg.endsOn || "") || (message || "") !== (cfg.message || "")
    : false;

  const handleSave = async () => {
    if (startsOn && endsOn && endsOn < startsOn) {
      void alertDialog("La date de fin doit être après la date de début.", { tone: "warning" });
      return;
    }
    setSaving(true);
    try {
      const data = await saveSiteTheme({ themeKey, enabled, startsOn: startsOn || null, endsOn: endsOn || null, message });
      setCfg(data);
      setSuccess(enabled ? "Thème enregistré ✓" : "Thème enregistré (désactivé) ✓");
      setTimeout(() => setSuccess(""), 4000);
    } catch (err) {
      void alertDialog(err instanceof Error ? err.message : "Erreur lors de l'enregistrement.", { tone: "danger" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="mx-auto max-w-[1100px] px-4 pb-16 sm:px-6">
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
            <p className="mt-1 max-w-xl text-sm text-white/80">
              Activez une décoration de saison (fête de fin d'année…) sur le site public, pour une période choisie.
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

      {error && (
        <div className="mt-4 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-600">{error}</div>
      )}
      {success && (
        <div className="mt-4 flex items-center gap-2 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {success}
        </div>
      )}

      {loading ? (
        <SkeletonStats className="mt-6" />
      ) : (
        <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_380px]">
          {/* Réglages */}
          <div className="space-y-5 rounded-3xl border border-line bg-white p-5 shadow-sm sm:p-6">
            {/* Interrupteur */}
            <div className="flex items-center justify-between gap-4 rounded-2xl border border-line bg-slate-50/60 p-4">
              <div>
                <p className="flex items-center gap-2 font-display text-sm font-bold text-dark"><Sparkles className="h-4 w-4 text-brand" /> Activer le thème</p>
                <p className="mt-0.5 text-xs text-muted">La déco n'apparaît que si le thème est activé <strong>et</strong> dans la période.</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                onClick={() => setEnabled((v) => !v)}
                className={cn("relative h-7 w-12 shrink-0 rounded-full transition", enabled ? "bg-emerald-500" : "bg-slate-300")}
              >
                <span className={cn("absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all", enabled ? "left-6" : "left-1")} />
              </button>
            </div>

            {/* Choix du thème */}
            <div>
              <label className="mb-1.5 block text-xs font-bold text-muted">Thème de l'événement</label>
              <FancySelect
                value={themeKey}
                onChange={setThemeKey}
                options={themes.map((t) => ({ value: t.key, label: t.available ? t.label : `${t.label} — bientôt` }))}
              />
              {current && !current.available && (
                <p className="mt-1.5 text-[11px] font-semibold text-amber-600">Ce thème n'est pas encore disponible : il ne pourra pas être activé.</p>
              )}
            </div>

            {/* Période */}
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-muted"><CalendarDays className="h-3.5 w-3.5" /> Période d'affichage</label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <span className="mb-1 block text-[11px] text-muted">Du</span>
                  <input type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} className="w-full rounded-xl border border-line bg-slate-50 px-3 py-2.5 text-sm text-dark outline-none transition focus:border-brand focus:bg-white" />
                </div>
                <div>
                  <span className="mb-1 block text-[11px] text-muted">Au</span>
                  <input type="date" value={endsOn} min={startsOn || undefined} onChange={(e) => setEndsOn(e.target.value)} className="w-full rounded-xl border border-line bg-slate-50 px-3 py-2.5 text-sm text-dark outline-none transition focus:border-brand focus:bg-white" />
                </div>
              </div>
              <p className="mt-1.5 text-[11px] text-muted">Laissez vide pour un affichage sans limite de date (tant que le thème est activé).</p>
            </div>

            {/* Message du bandeau */}
            <div>
              <label className="mb-1.5 block text-xs font-bold text-muted">Message du bandeau</label>
              <input
                type="text"
                value={message}
                maxLength={200}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={defaultMessage || "Message festif affiché en haut de la vitrine"}
                className="w-full rounded-xl border border-line bg-slate-50 px-3 py-2.5 text-sm text-dark outline-none transition focus:border-brand focus:bg-white"
              />
              <p className="mt-1.5 text-[11px] text-muted">Vide = message par défaut du thème. Les emojis (🎄 ❄️ ✨) sont acceptés.</p>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
              <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold", activePreview ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500")}>
                <span className={cn("h-2 w-2 rounded-full", activePreview ? "bg-emerald-500" : "bg-slate-400")} />
                {activePreview ? "Actif maintenant" : "Inactif maintenant"}
              </span>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || !dirty}
                className="inline-flex items-center gap-2 rounded-2xl bg-brand px-5 py-2.5 text-sm font-bold text-white shadow-lg transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? "Enregistrement…" : "Enregistrer"}
              </button>
            </div>
          </div>

          {/* Aperçu */}
          <div className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-wide text-muted">Aperçu</p>
            <ThemePreview themeKey={themeKey} message={message || defaultMessage} active={activePreview} />
            <p className="text-[11px] leading-relaxed text-muted">
              Déco <strong>légère</strong> : un bandeau en haut de la vitrine, un effet animé discret en fond
              ({themeKey === "ramadan" ? "étoiles" : themeKey === "rentree" ? "confettis" : "neige"}) et un ornement
              sur le logo (vitrine, login/inscription et espace étudiant). La mise en page du site ne change pas.
            </p>
          </div>
        </div>
      )}
    </main>
  );
}
