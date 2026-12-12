// Sessions de départ (rentrées) : février et septembre.
// Une session reste proposée jusqu'au dernier jour de son mois, puis la suivante apparaît :
// on propose toujours les 4 prochaines (ex. en décembre 2026 : Février 2027 → Septembre 2028).
const MONTHS = [
  { month: 2, label: "Février" },
  { month: 9, label: "Septembre" }
];
const COUNT = 4;

function tunisNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis", year: "numeric", month: "2-digit" }).formatToParts(now);
  return { year: Number(parts.find((p) => p.type === "year").value), month: Number(parts.find((p) => p.type === "month").value) };
}

function upcomingIntakes(now = new Date()) {
  const { year, month } = tunisNow(now);
  const list = [];
  for (let y = year; list.length < COUNT; y += 1) {
    for (const m of MONTHS) {
      if (y === year && m.month < month) continue; // mois déjà terminé
      list.push(`${m.label} ${y}`);
      if (list.length === COUNT) break;
    }
  }
  return list;
}

// « Septembre 2027 » → { year: 2027, month: 9 } ; null si le texte n'est pas une session.
function parseIntake(label) {
  const match = /^(Février|Septembre)\s+(\d{4})$/.exec(String(label || "").trim());
  if (!match) return null;
  return { year: Number(match[2]), month: match[1] === "Février" ? 2 : 9 };
}

// Vide, illisible ou mois terminé : le conseiller doit choisir une nouvelle session.
function needsUpdate(label, now = new Date()) {
  const parsed = parseIntake(label);
  if (!parsed) return true;
  const { year, month } = tunisNow(now);
  return parsed.year < year || (parsed.year === year && parsed.month < month);
}

function isSelectable(label, now = new Date()) {
  return upcomingIntakes(now).includes(String(label || "").trim());
}

module.exports = { upcomingIntakes, parseIntake, needsUpdate, isSelectable };
