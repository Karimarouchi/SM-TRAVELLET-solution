const repo = require("../repositories/siteThemeRepository");

// ── Thèmes saisonniers récurrents, calendrier codé en dur ──────────────────────
// Deux types de récurrence :
//  • greg  : dates grégoriennes fixes qui reviennent chaque année (ex. 20 déc → 2 jan).
//  • hijri : fête musulmane ancrée sur une occurrence 2027 et qui AVANCE d'environ
//            11 jours chaque année (le calendrier lunaire est ~11 j plus court).
// Remarque : le décalage fixe de 11 j est une approximation (la vraie avance est de
// 10 à 12 j). Sur de nombreuses années, un petit ajustement des ancres peut être utile.
const THEMES = [
  {
    key: "fin-annee", label: "Fête de fin d'année", available: true,
    recurrence: "greg", sched: { start: [12, 20], end: [1, 2] },
    defaultMessage: "🎄 Joyeuses fêtes — toute l'équipe SM Edu Travel vous accompagne ❄️"
  },
  {
    key: "ramadan", label: "Ramadan", available: true,
    recurrence: "hijri", sched: { start: "2027-02-07", end: "2027-03-08" },
    defaultMessage: "🌙 Ramadan Moubarak — que ce mois vous soit doux et béni ✨"
  },
  {
    key: "aid-fitr", label: "Aïd el-Fitr", available: true,
    recurrence: "hijri", sched: { start: "2027-03-09", end: "2027-03-11" },
    defaultMessage: "🌙 Aïd el-Fitr Moubarak — joyeuses fêtes à vous et vos proches ✨"
  },
  {
    key: "aid-kebir", label: "Aïd el-Adha (Aïd el-Kébir)", available: true,
    recurrence: "hijri", sched: { start: "2027-05-16", end: "2027-05-18" },
    defaultMessage: "🕌 Aïd el-Adha Moubarak — belle fête à vous et vos proches ✨"
  },
  {
    key: "rentree", label: "Rentrée universitaire", available: true,
    recurrence: "greg", sched: { start: [9, 1], end: [9, 30] },
    defaultMessage: "🎓 Bonne rentrée — votre avenir à l'étranger commence ici ✨"
  }
];

const themeOf = (key) => THEMES.find((t) => t.key === key) || null;

// ── Dates (en UTC pour éviter les surprises de fuseau) ─────────────────────────
const DAY = 86400000;
const utc = (y, m, d) => Date.UTC(y, m - 1, d);
const parseISO = (s) => { const [y, m, d] = s.split("-").map(Number); return utc(y, m, d); };
const fmt = (ms) => {
  const dt = new Date(ms); const p = (n) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`;
};
function todayMs() { const n = new Date(); return utc(n.getFullYear(), n.getMonth() + 1, n.getDate()); }

// Fenêtres candidates pour un thème grégorien (gère le passage d'année, ex. déc → jan).
function gregCandidates(sched, ty) {
  const [sm, sd] = sched.start, [em, ed] = sched.end;
  const out = [];
  for (const y of [ty - 1, ty, ty + 1]) {
    const endYear = em < sm ? y + 1 : y;
    out.push({ start: utc(y, sm, sd), end: utc(endYear, em, ed) });
  }
  return out;
}

// Fenêtres candidates pour un thème lunaire : chaque occurrence est ~354 jours après la
// précédente (année lunaire), soit ~11 j plus tôt chaque année grégorienne. k = années depuis 2027.
const LUNAR_YEAR = 354;
function hijriCandidates(sched) {
  const s = parseISO(sched.start), e = parseISO(sched.end);
  const out = [];
  for (let k = -25; k <= 40; k++) out.push({ start: s + k * LUNAR_YEAR * DAY, end: e + k * LUNAR_YEAR * DAY });
  return out;
}

// Choisit la fenêtre en cours (contient aujourd'hui), sinon la prochaine, sinon la dernière passée.
function selectWindow(cands, t) {
  const cur = cands.find((w) => t >= w.start && t <= w.end);
  if (cur) return { start: cur.start, end: cur.end, activeNow: true };
  const up = cands.filter((w) => w.start > t).sort((a, b) => a.start - b.start)[0];
  if (up) return { start: up.start, end: up.end, activeNow: false };
  const past = cands.filter((w) => w.end < t).sort((a, b) => b.end - a.end)[0];
  return past ? { start: past.start, end: past.end, activeNow: false } : null;
}

function windowFor(theme, t) {
  const ty = new Date(t).getUTCFullYear();
  const cands = theme.recurrence === "greg" ? gregCandidates(theme.sched, ty) : hijriCandidates(theme.sched);
  return selectWindow(cands, t);
}

// Thème affiché aujourd'hui : parmi les thèmes activés et actifs, celui dont la fenêtre
// a commencé le plus récemment (ainsi l'Aïd prend le relais sur la fin du Ramadan).
function pickActive(prefs, t) {
  let best = null;
  for (const th of THEMES) {
    const p = prefs[th.key];
    if (!p || !p.enabled || !th.available) continue;
    const w = windowFor(th, t);
    if (w && w.activeNow && (!best || w.start > best.w.start)) best = { th, w, p };
  }
  return best;
}

// ── Vues ───────────────────────────────────────────────────────────────────────

// Vitrine (public) : le thème à afficher aujourd'hui (forme inchangée pour les clients).
async function getPublic() {
  const prefs = await repo.all();
  const best = pickActive(prefs, todayMs());
  if (!best) return { active: false, themeKey: null, message: null };
  const message = (best.p.message && best.p.message.trim()) || best.th.defaultMessage;
  return { active: true, themeKey: best.th.key, message };
}

const recurrenceLabel = (th) => th.recurrence === "hijri" ? "Chaque année (~11 j plus tôt)" : "Chaque année (dates fixes)";

// Admin : la liste des thèmes avec leur réglage, la prochaine occurrence calculée et l'état.
async function getAdmin() {
  const prefs = await repo.all();
  const t = todayMs();
  const active = pickActive(prefs, t);
  const themes = THEMES.map((th) => {
    const p = prefs[th.key] || { enabled: false, message: "" };
    const w = windowFor(th, t);
    return {
      key: th.key, label: th.label, available: th.available,
      enabled: Boolean(p.enabled), message: p.message || "", defaultMessage: th.defaultMessage,
      recurrence: recurrenceLabel(th),
      window: w ? { start: fmt(w.start), end: fmt(w.end), activeNow: Boolean(p.enabled && w.activeNow) } : null
    };
  });
  return { activeKey: active ? active.th.key : null, themes };
}

// Admin : active/désactive un thème et enregistre son message.
async function update(payload) {
  const key = String(payload.themeKey || "").trim();
  const th = themeOf(key);
  if (!th) { const e = new Error("Thème inconnu."); e.status = 400; throw e; }
  const enabled = Boolean(payload.enabled);
  if (enabled && !th.available) { const e = new Error("Ce thème n'est pas encore disponible."); e.status = 400; throw e; }
  const message = payload.message != null ? String(payload.message).slice(0, 300) : "";
  await repo.set(key, enabled, message);
  return getAdmin();
}

module.exports = { getPublic, getAdmin, update };
