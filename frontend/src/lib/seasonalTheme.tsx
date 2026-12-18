import { API_URL } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { useEffect, useMemo, useState, type CSSProperties, type ReactElement } from "react";

// ── Thème saisonnier de la vitrine, partagé par le CRM (logo décoré + effet animé sur login/étudiant) ──
// La source de vérité est l'endpoint public /api/public/site-theme (piloté depuis l'admin).

export type SeasonalKey = "fin-annee" | "ramadan" | "aid-fitr" | "aid-kebir" | "rentree";
const KEYS: SeasonalKey[] = ["fin-annee", "ramadan", "aid-fitr", "aid-kebir", "rentree"];
const isKey = (v: string): v is SeasonalKey => (KEYS as string[]).includes(v);

export type SeasonalState = { active: boolean; themeKey: SeasonalKey | null; message: string };
const INACTIVE: SeasonalState = { active: false, themeKey: null, message: "" };

// ── Aperçu : permet de voir un thème tout de suite (sans attendre sa date). ──
// Déclenché par ?season=<clé> dans l'URL (ou "off"), puis mémorisé le temps de la session.
const PREVIEW_STORAGE = "seasonPreview";
export function setSeasonPreview(key: SeasonalKey | null) {
  try { if (key) sessionStorage.setItem(PREVIEW_STORAGE, key); else sessionStorage.removeItem(PREVIEW_STORAGE); } catch { /* ignore */ }
}
export function getSeasonPreview(): SeasonalKey | null {
  try { const v = sessionStorage.getItem(PREVIEW_STORAGE); return v && isKey(v) ? v : null; } catch { return null; }
}
function readPreviewFromUrl() {
  const hash = window.location.hash;
  const q = hash.indexOf("?");
  if (q === -1) return;
  const v = new URLSearchParams(hash.slice(q + 1)).get("season");
  if (!v) return;
  if (v === "off") setSeasonPreview(null);
  else if (isKey(v)) setSeasonPreview(v);
}
function previewState(): SeasonalState | null {
  readPreviewFromUrl();
  const key = getSeasonPreview();
  return key ? { active: true, themeKey: key, message: "" } : null;
}

// Cache au niveau module : une seule requête pour toute l'app.
let cache: SeasonalState | null = null;
let inflight: Promise<SeasonalState> | null = null;

function load(): Promise<SeasonalState> {
  if (cache) return Promise.resolve(cache);
  if (!inflight) {
    inflight = fetch(`${API_URL}/api/public/site-theme`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        cache = d && d.active && isKey(d.themeKey)
          ? { active: true, themeKey: d.themeKey as SeasonalKey, message: d.message || "" }
          : INACTIVE;
        return cache;
      })
      .catch(() => {
        cache = INACTIVE;
        return cache;
      });
  }
  return inflight;
}

export function useSeasonalTheme(): SeasonalState {
  const [state, setState] = useState<SeasonalState>(() => previewState() || cache || INACTIVE);
  useEffect(() => {
    const preview = previewState();
    if (preview) { setState(preview); return; }
    let on = true;
    load().then((s) => { if (on) setState(s); });
    return () => { on = false; };
  }, []);
  return state;
}

// ── Ornements SVG (posés sur le coin haut-gauche du logo) ──────────────────────

// Bonnet de Noël : corps rouge dégradé, fourrure blanche, pompon.
function SantaHat() {
  return (
    <svg viewBox="0 0 50 46" width="100%" height="100%" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="hatRed" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f04248" />
          <stop offset="1" stopColor="#c20e1a" />
        </linearGradient>
      </defs>
      <path d="M9 33 Q11 9 31 9 Q45 10 41 27 Q28 31 9 33 Z" fill="url(#hatRed)" />
      <path d="M9 33 Q20 22 41 27 Q28 31 9 33 Z" fill="#000" opacity=".12" />
      <ellipse cx="10.5" cy="34.5" rx="11" ry="5.3" fill="#fff" />
      <ellipse cx="10.5" cy="33.5" rx="11" ry="4.6" fill="#eef2f7" opacity=".7" />
      <circle cx="42" cy="22" r="5.6" fill="#fff" />
      <circle cx="42" cy="22" r="5.6" fill="#fff" opacity=".4" />
    </svg>
  );
}

// Croissant doré + petite étoile pour le Ramadan.
function Crescent() {
  return (
    <svg viewBox="0 0 50 50" width="100%" height="100%" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="moonGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fde68a" />
          <stop offset="1" stopColor="#d4a017" />
        </linearGradient>
      </defs>
      <path d="M31 7 A18 18 0 1 0 31 43 A14.5 14.5 0 1 1 31 7 Z" fill="url(#moonGold)" />
      <path d="M43 9 l1.7 4.1 4.3 .4 -3.3 2.8 1 4.2 -3.7 -2.3 -3.7 2.3 1 -4.2 -3.3 -2.8 4.3 -.4 Z" fill="#fde68a" />
    </svg>
  );
}

// Toque de diplômé (mortier) + pompon doré pour la rentrée.
function GradCap() {
  return (
    <svg viewBox="0 0 52 44" width="100%" height="100%" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="capNavy" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#334155" />
          <stop offset="1" stopColor="#0f172a" />
        </linearGradient>
      </defs>
      <path d="M13 20 L13 29 Q26 37 39 29 L39 20 Z" fill="url(#capNavy)" />
      <polygon points="26,8 49,18 26,28 3,18" fill="#1e293b" />
      <polygon points="26,8 49,18 26,22 3,18" fill="#334155" opacity=".55" />
      <path d="M49 18 L49 30" stroke="#d4a017" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="49" cy="32" r="3" fill="#f59e0b" />
    </svg>
  );
}

// Lanterne (fanous) dorée pour les Aïd.
function Lantern() {
  return (
    <svg viewBox="0 0 40 50" width="100%" height="100%" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="lanternGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fde68a" />
          <stop offset="1" stopColor="#c6881a" />
        </linearGradient>
      </defs>
      <path d="M18 2 h4 v4 h-4 Z" fill="#b45309" />
      <path d="M13 11 l3 -4 h8 l3 4 Z" fill="#d4a017" />
      <rect x="10" y="11" width="20" height="27" rx="7" fill="url(#lanternGold)" />
      <rect x="14" y="15" width="12" height="19" rx="4" fill="#7c2d12" opacity=".4" />
      <path d="M17 24 q3 -5 6 0 q-3 5 -6 0 Z" fill="#fde68a" />
      <path d="M13 38 l3 5 h8 l3 -5 Z" fill="#d4a017" />
      <circle cx="20" cy="45" r="2.4" fill="#f59e0b" />
    </svg>
  );
}

const ORNAMENTS: Record<SeasonalKey, () => ReactElement> = {
  "fin-annee": SantaHat,
  ramadan: Crescent,
  "aid-fitr": Lantern,
  "aid-kebir": Lantern,
  rentree: GradCap
};

// Métadonnées visuelles par thème (bandeau + effet), partagées avec l'aperçu admin.
export const SEASONAL_META: Record<SeasonalKey, { label: string; effect: "snow" | "stars" | "confetti"; bannerGradient: string }> = {
  "fin-annee": { label: "Fête de fin d'année", effect: "snow", bannerGradient: "linear-gradient(90deg,#b91c1c 0%,#dc2626 45%,#047857 100%)" },
  ramadan: { label: "Ramadan", effect: "stars", bannerGradient: "linear-gradient(90deg,#4c1d95 0%,#6d28d9 45%,#b45309 100%)" },
  "aid-fitr": { label: "Aïd el-Fitr", effect: "confetti", bannerGradient: "linear-gradient(90deg,#047857 0%,#059669 45%,#d4a017 100%)" },
  "aid-kebir": { label: "Aïd el-Adha", effect: "confetti", bannerGradient: "linear-gradient(90deg,#0f766e 0%,#0d9488 45%,#b45309 100%)" },
  rentree: { label: "Rentrée universitaire", effect: "confetti", bannerGradient: "linear-gradient(90deg,#1d4ed8 0%,#6d28d9 50%,#d97706 100%)" }
};

/** Ornement d'un thème donné, indépendant de l'état actif (pour l'aperçu admin). */
export function SeasonalOrnament({ themeKey, size = 22, className }: { themeKey: SeasonalKey; size?: number; className?: string }) {
  const Ornament = ORNAMENTS[themeKey];
  if (!Ornament) return null;
  return (
    <span aria-hidden className={cn("seasonal-ornament pointer-events-none absolute z-20", className)} style={{ width: size, height: size }}>
      <Ornament />
    </span>
  );
}

/**
 * Ornement de saison posé sur un logo. Le logo doit être dans un conteneur `position: relative`.
 * `size` = largeur de l'ornement en px ; `className` surcharge le positionnement par défaut.
 */
export function LogoOrnament({ size = 22, className }: { size?: number; className?: string }) {
  const { active, themeKey } = useSeasonalTheme();
  if (!active || !themeKey) return null;
  const Ornament = ORNAMENTS[themeKey];
  return (
    <span
      aria-hidden
      className={cn("seasonal-ornament pointer-events-none absolute left-[-9px] top-[-13px] z-20", className)}
      style={{ width: size, height: size }}
    >
      <Ornament />
    </span>
  );
}

// Particules de l'effet de fond, selon le thème (neige, étoiles, confettis).
const SNOW_GLYPHS = ["❄", "❅", "❆", "•"];
const STAR_GLYPHS = ["✦", "✧", "✵", "·"];
const CONFETTI_COLORS = ["#f59e0b", "#6d28d9", "#2563eb", "#10b981", "#ef4444", "#d4a017"];

/**
 * Effet de saison plein écran (neige / étoiles / confettis), visible sur les pages du CRM
 * quand un thème est actif. Monté une seule fois (App). Rien si aucun thème actif.
 */
export function SeasonalEffect() {
  const { active, themeKey } = useSeasonalTheme();
  const effect = themeKey ? SEASONAL_META[themeKey].effect : "snow";
  const particles = useMemo(() => {
    const n = effect === "confetti" ? 24 : 18;
    return Array.from({ length: n }, (_, i) => {
      const style: CSSProperties = {
        left: `${Math.random() * 100}%`,
        animationDuration: `${(effect === "stars" ? 7 : 6) + Math.random() * 8}s`,
        animationDelay: `${-Math.random() * 12}s`,
        opacity: Number((0.4 + Math.random() * 0.5).toFixed(2))
      };
      (style as Record<string, string>)["--dx"] = `${Math.round(Math.random() * 60 - 30)}px`;
      if (effect === "confetti") {
        style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
        return <span key={i} className="p" style={style} />;
      }
      style.fontSize = `${8 + Math.random() * 12}px`;
      const glyphs = effect === "stars" ? STAR_GLYPHS : SNOW_GLYPHS;
      return <span key={i} className="p" style={style}>{glyphs[i % glyphs.length]}</span>;
    });
  }, [effect, themeKey]);

  if (!active || !themeKey) return null;
  return <div aria-hidden className={cn("seasonal-fx", `fx-${effect}`)}>{particles}</div>;
}
