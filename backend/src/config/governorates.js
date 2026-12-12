// Les 24 gouvernorats de Tunisie (liste fermée : évite les fautes de frappe et les doublons dans les statistiques).
const GOVERNORATES = [
  "Ariana", "Béja", "Ben Arous", "Bizerte", "Gabès", "Gafsa", "Jendouba", "Kairouan", "Kasserine", "Kébili", "Le Kef", "Mahdia",
  "La Manouba", "Médenine", "Monastir", "Nabeul", "Sfax", "Sidi Bouzid", "Siliana", "Sousse", "Tataouine", "Tozeur", "Tunis", "Zaghouan"
];

function normalizeGovernorate(value) {
  const wanted = String(value || "").trim().toLowerCase();
  return GOVERNORATES.find((g) => g.toLowerCase() === wanted) || "";
}

module.exports = { GOVERNORATES, normalizeGovernorate };
