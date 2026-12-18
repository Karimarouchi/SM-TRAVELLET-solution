const repo = require("../repositories/siteThemeRepository");

// Catalogue des thèmes saisonniers. Extensible : il suffit de passer available=true
// (et d'ajouter le CSS correspondant dans la vitrine index.html) pour en livrer un nouveau.
const THEME_CATALOG = [
  { key: "fin-annee", label: "Fête de fin d'année", available: true, defaultMessage: "🎄 Joyeuses fêtes — toute l'équipe SM Edu Travel vous accompagne ❄️" },
  { key: "ramadan", label: "Ramadan", available: true, defaultMessage: "🌙 Ramadan Moubarak — que ce mois vous soit doux et béni ✨" },
  { key: "rentree", label: "Rentrée universitaire", available: true, defaultMessage: "🎓 Bonne rentrée — votre avenir à l'étranger commence ici ✨" },
  { key: "aid", label: "Aïd", available: false, defaultMessage: "Aïd Moubarak ✨" }
];

const themeOf = (key) => THEME_CATALOG.find((t) => t.key === key) || null;

// Date du jour au format YYYY-MM-DD (comparaison simple, sans fuseau).
function todayStr() {
  const now = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

// Une colonne DATE pg revient en objet Date (ou string) : on normalise en YYYY-MM-DD, ou null.
function dateStr(value) {
  if (!value) return null;
  if (value instanceof Date) {
    const p = (n) => String(n).padStart(2, "0");
    return `${value.getFullYear()}-${p(value.getMonth() + 1)}-${p(value.getDate())}`;
  }
  return String(value).slice(0, 10);
}

// Le thème est actif s'il est activé ET (pas de période définie OU aujourd'hui dans la période).
function isActive(row) {
  if (!row || !row.enabled) return false;
  const theme = themeOf(row.theme_key);
  if (!theme || !theme.available) return false;
  const today = todayStr();
  const start = dateStr(row.starts_on);
  const end = dateStr(row.ends_on);
  if (start && today < start) return false;
  if (end && today > end) return false;
  return true;
}

// Vue publique (vitrine) : uniquement ce qui est nécessaire pour afficher la déco.
async function getPublic() {
  const row = await repo.get();
  if (!isActive(row)) return { active: false, themeKey: null, message: null };
  const theme = themeOf(row.theme_key);
  return {
    active: true,
    themeKey: row.theme_key,
    message: (row.message && row.message.trim()) || theme.defaultMessage || null
  };
}

// Vue admin : la config complète + l'état calculé + le catalogue des thèmes.
async function getAdmin() {
  const row = await repo.get();
  return {
    themeKey: row ? row.theme_key : "fin-annee",
    enabled: row ? row.enabled : false,
    startsOn: dateStr(row && row.starts_on),
    endsOn: dateStr(row && row.ends_on),
    message: (row && row.message) || "",
    updatedAt: row ? row.updated_at : null,
    activeNow: isActive(row),
    themes: THEME_CATALOG.map((t) => ({ key: t.key, label: t.label, available: t.available, defaultMessage: t.defaultMessage || "" }))
  };
}

// Enregistre la config. Valide le thème (doit exister et être disponible si on l'active) et les dates.
async function update(payload) {
  const themeKey = String(payload.themeKey || "").trim();
  const theme = themeOf(themeKey);
  if (!theme) { const e = new Error("Thème inconnu."); e.status = 400; throw e; }
  const enabled = Boolean(payload.enabled);
  if (enabled && !theme.available) { const e = new Error("Ce thème n'est pas encore disponible."); e.status = 400; throw e; }

  const isoDate = /^\d{4}-\d{2}-\d{2}$/;
  const startsOn = payload.startsOn ? String(payload.startsOn).slice(0, 10) : null;
  const endsOn = payload.endsOn ? String(payload.endsOn).slice(0, 10) : null;
  if (startsOn && !isoDate.test(startsOn)) { const e = new Error("Date de début invalide."); e.status = 400; throw e; }
  if (endsOn && !isoDate.test(endsOn)) { const e = new Error("Date de fin invalide."); e.status = 400; throw e; }
  if (startsOn && endsOn && endsOn < startsOn) { const e = new Error("La date de fin doit être après la date de début."); e.status = 400; throw e; }

  const message = payload.message != null ? String(payload.message).slice(0, 300) : null;
  const row = await repo.set({ themeKey, enabled, startsOn, endsOn, message });
  return {
    themeKey: row.theme_key,
    enabled: row.enabled,
    startsOn: dateStr(row.starts_on),
    endsOn: dateStr(row.ends_on),
    message: row.message || "",
    updatedAt: row.updated_at,
    activeNow: isActive(row),
    themes: THEME_CATALOG.map((t) => ({ key: t.key, label: t.label, available: t.available, defaultMessage: t.defaultMessage || "" }))
  };
}

module.exports = { getPublic, getAdmin, update };
