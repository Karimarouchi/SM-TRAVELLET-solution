// Cycle de paie des commissions (heure de Tunis).
// Le cycle d'un mois M va du 26 du mois précédent à 00:00 au 25 de M à 23:59 : il est payé le 26 de M.
// Il est CLOS le 26 à 00:00 : son montant ne bouge plus de toute la journée du 26 (une commission gagnée
// le 26 à 12:00 appartient au cycle du mois suivant). Seuls les cycles clos peuvent être versés.
const TZ = "Africa/Tunis";

function tunisParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(date)).split("-");
  return { year: Number(parts[0]), month: Number(parts[1]), day: Number(parts[2]) };
}

function pad(n) { return String(n).padStart(2, "0"); }

// "2026-12" : le mois de paie auquel appartient une commission gagnée à cet instant.
function cycleKey(date) {
  let { year, month, day } = tunisParts(date);
  if (day >= 26) {
    month += 1;
    if (month > 12) { month = 1; year += 1; }
  }
  return `${year}-${pad(month)}`;
}

// Jour (heure de Tunis) à partir duquel le cycle est clos et payable.
function closesOn(key) {
  return `${key}-26`;
}

function isClosed(key, now = new Date()) {
  const p = tunisParts(now);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}` >= closesOn(key);
}

module.exports = { cycleKey, isClosed, closesOn, tunisParts };
