const repo = require("../repositories/siteThemeRepository");

// ── Thèmes saisonniers récurrents, calendrier codé en dur (ancre par défaut) ───
// Deux types de récurrence :
//  • greg  : dates grégoriennes fixes qui reviennent chaque année (seuls jour+mois comptent).
//  • hijri : fête musulmane ancrée sur une occurrence 2027 et qui AVANCE d'environ 11 jours par an
//            (année lunaire ≈ 354 j). L'ancre par défaut peut être remplacée par l'admin.
// Remarque : le pas de 354 j (≈ 11 j/an) est une approximation ; l'admin peut corriger l'ancre.
const THEMES = [
  {
    key: "fin-annee", label: "Fête de fin d'année", available: true, recurrence: "greg",
    anchor: { start: "2026-12-20", end: "2027-01-02" },
    defaultMessage: "🎄 Joyeuses fêtes — toute l'équipe SM Edu Travel vous accompagne ❄️"
  },
  {
    key: "ramadan", label: "Ramadan", available: true, recurrence: "hijri",
    anchor: { start: "2027-02-07", end: "2027-03-08" },
    defaultMessage: "🌙 Ramadan Moubarak — que ce mois vous soit doux et béni ✨"
  },
  {
    key: "aid-fitr", label: "Aïd el-Fitr", available: true, recurrence: "hijri",
    anchor: { start: "2027-03-09", end: "2027-03-11" },
    defaultMessage: "🌙 Aïd el-Fitr Moubarak — joyeuses fêtes à vous et vos proches ✨"
  },
  {
    key: "aid-kebir", label: "Aïd el-Adha (Aïd el-Kébir)", available: true, recurrence: "hijri",
    anchor: { start: "2027-05-16", end: "2027-05-18" },
    defaultMessage: "🕌 Aïd el-Adha Moubarak — belle fête à vous et vos proches ✨"
  },
  {
    key: "rentree", label: "Rentrée universitaire", available: true, recurrence: "greg",
    anchor: { start: "2027-09-01", end: "2027-09-30" },
    defaultMessage: "🎓 Bonne rentrée — votre avenir à l'étranger commence ici ✨"
  }
];

const themeOf = (key) => THEMES.find((t) => t.key === key) || null;

// ── Dates (en UTC pour éviter les surprises de fuseau) ─────────────────────────
const DAY = 86400000;
const LUNAR_YEAR = 354;
const utc = (y, m, d) => Date.UTC(y, m - 1, d);
const parseISO = (s) => { const [y, m, d] = s.split("-").map(Number); return utc(y, m, d); };
const fmt = (ms) => {
  const dt = new Date(ms); const p = (n) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`;
};
// Une colonne DATE pg revient en Date (minuit local) ou string : on normalise en YYYY-MM-DD.
const dateStr = (v) => {
  if (!v) return null;
  if (v instanceof Date) { const p = (n) => String(n).padStart(2, "0"); return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`; }
  return String(v).slice(0, 10);
};
function todayMs() { const n = new Date(); return utc(n.getFullYear(), n.getMonth() + 1, n.getDate()); }

// Ancre effective : celle choisie par l'admin si elle existe, sinon celle du code.
function effectiveAnchor(theme, pref) {
  const cs = pref && dateStr(pref.anchorStart);
  const ce = pref && dateStr(pref.anchorEnd);
  if (cs && ce) return { start: cs, end: ce, custom: true };
  return { start: theme.anchor.start, end: theme.anchor.end, custom: false };
}

// Fenêtres candidates pour une ancre grégorienne (gère le passage d'année, ex. déc → jan).
function gregCandidates(anchor, ty) {
  const [, sm, sd] = anchor.start.split("-").map(Number);
  const [, em, ed] = anchor.end.split("-").map(Number);
  const out = [];
  for (const y of [ty - 1, ty, ty + 1]) {
    const endYear = em < sm ? y + 1 : y;
    out.push({ start: utc(y, sm, sd), end: utc(endYear, em, ed) });
  }
  return out;
}

// Fenêtres candidates pour une ancre lunaire : chaque occurrence ≈ 354 j après la précédente.
function hijriCandidates(anchor) {
  const s = parseISO(anchor.start), e = parseISO(anchor.end);
  const out = [];
  for (let k = -25; k <= 40; k++) out.push({ start: s + k * LUNAR_YEAR * DAY, end: e + k * LUNAR_YEAR * DAY });
  return out;
}

// Fenêtre en cours (contient aujourd'hui), sinon la prochaine, sinon la dernière passée.
function selectWindow(cands, t) {
  const cur = cands.find((w) => t >= w.start && t <= w.end);
  if (cur) return { start: cur.start, end: cur.end, activeNow: true };
  const up = cands.filter((w) => w.start > t).sort((a, b) => a.start - b.start)[0];
  if (up) return { start: up.start, end: up.end, activeNow: false };
  const past = cands.filter((w) => w.end < t).sort((a, b) => b.end - a.end)[0];
  return past ? { start: past.start, end: past.end, activeNow: false } : null;
}

function windowFor(theme, pref, t) {
  const anchor = effectiveAnchor(theme, pref);
  const ty = new Date(t).getUTCFullYear();
  const cands = theme.recurrence === "greg" ? gregCandidates(anchor, ty) : hijriCandidates(anchor);
  return selectWindow(cands, t);
}

// Thème affiché aujourd'hui : parmi les thèmes activés et actifs, celui dont la fenêtre
// a commencé le plus récemment (ainsi l'Aïd prend le relais sur la fin du Ramadan).
function pickActive(prefs, t) {
  let best = null;
  for (const th of THEMES) {
    const p = prefs[th.key];
    if (!p || !p.enabled || !th.available) continue;
    const w = windowFor(th, p, t);
    if (w && w.activeNow && (!best || w.start > best.w.start)) best = { th, w, p };
  }
  return best;
}

const recurrenceLabel = (th) => th.recurrence === "hijri" ? "Chaque année (~11 j plus tôt)" : "Chaque année (dates fixes)";

// ── Vues ───────────────────────────────────────────────────────────────────────

// Vitrine (public) : le thème à afficher aujourd'hui (forme inchangée pour les clients).
async function getPublic() {
  const prefs = await repo.all();
  const best = pickActive(prefs, todayMs());
  if (!best) return { active: false, themeKey: null, message: null };
  const message = (best.p.message && best.p.message.trim()) || best.th.defaultMessage;
  return { active: true, themeKey: best.th.key, message };
}

// Admin : liste des thèmes avec réglage, ancre (date de référence modifiable) et occurrence calculée.
async function getAdmin() {
  const prefs = await repo.all();
  const t = todayMs();
  const active = pickActive(prefs, t);
  const themes = THEMES.map((th) => {
    const p = prefs[th.key] || {};
    const anchor = effectiveAnchor(th, p);
    const w = windowFor(th, p, t);
    return {
      key: th.key, label: th.label, available: th.available, recurrence: recurrenceLabel(th), recurrenceType: th.recurrence,
      enabled: Boolean(p.enabled), message: p.message || "", defaultMessage: th.defaultMessage,
      anchorStart: anchor.start, anchorEnd: anchor.end, customAnchor: anchor.custom,
      window: w ? { start: fmt(w.start), end: fmt(w.end), activeNow: Boolean(p.enabled && w.activeNow) } : null
    };
  });
  return { activeKey: active ? active.th.key : null, themes };
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Admin : active/désactive, message, et date de référence (ancre) modifiable.
async function update(payload) {
  const key = String(payload.themeKey || "").trim();
  const th = themeOf(key);
  if (!th) { const e = new Error("Thème inconnu."); e.status = 400; throw e; }
  const enabled = Boolean(payload.enabled);
  if (enabled && !th.available) { const e = new Error("Ce thème n'est pas encore disponible."); e.status = 400; throw e; }
  const message = payload.message != null ? String(payload.message).slice(0, 300) : "";

  // Ancre : les deux dates ensemble (sinon on efface = retour à la date du code).
  const rawStart = payload.anchorStart ? String(payload.anchorStart).slice(0, 10) : "";
  const rawEnd = payload.anchorEnd ? String(payload.anchorEnd).slice(0, 10) : "";
  let anchorStart = null, anchorEnd = null;
  if (rawStart || rawEnd) {
    if (!ISO.test(rawStart) || !ISO.test(rawEnd)) { const e = new Error("Date de référence invalide."); e.status = 400; throw e; }
    if (rawEnd < rawStart) { const e = new Error("La date de fin doit être après la date de début."); e.status = 400; throw e; }
    anchorStart = rawStart; anchorEnd = rawEnd;
  }

  await repo.set(key, enabled, message, anchorStart, anchorEnd);
  return getAdmin();
}

module.exports = { getPublic, getAdmin, update };
