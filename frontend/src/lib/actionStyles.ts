// Code couleur unique des « actions à faire », partagé par l'espace Conseiller (sales) et l'espace Gestionnaire de dossiers (RDV) :
// un même type d'action a toujours la même couleur, quel que soit l'espace et son degré d'urgence.
export type ActionCategory = "payment" | "documents" | "passport" | "outreach" | "meeting" | "filing" | "answer" | "refusal";

export const ACTION_STYLES: Record<ActionCategory, { box: string; icon: string; label: string }> = {
  payment: { box: "border-red-200 bg-red-50/60", icon: "bg-red-100 text-red-600", label: "Paiement" },
  documents: { box: "border-amber-200 bg-amber-50/60", icon: "bg-amber-100 text-amber-700", label: "Documents" },
  passport: { box: "border-orange-200 bg-orange-50/60", icon: "bg-orange-100 text-orange-600", label: "Passeport" },
  outreach: { box: "border-violet-200 bg-violet-50/60", icon: "bg-violet-100 text-brand", label: "Relance étudiant" },
  meeting: { box: "border-sky-200 bg-sky-50/60", icon: "bg-sky-100 text-sky-600", label: "Réunion / entretien" },
  filing: { box: "border-emerald-200 bg-emerald-50/60", icon: "bg-emerald-100 text-emerald-600", label: "Dépôt" },
  answer: { box: "border-indigo-200 bg-indigo-50/60", icon: "bg-indigo-100 text-indigo-600", label: "Réponse / décision" },
  refusal: { box: "border-rose-200 bg-rose-50/60", icon: "bg-rose-100 text-rose-600", label: "Refus / report" }
};

// Espace conseiller : clé de l'action (back-end) → catégorie.
const SALES_KEYS: Record<string, ActionCategory> = {
  "registration-payment": "payment",
  "visa-payment": "payment",
  payment: "payment",
  "docs-review": "documents",
  "visa-docs": "documents",
  passport: "passport",
  onboarding: "outreach",
  stalled: "outreach",
  rejected: "refusal",
  intake: "answer",
  gender: "answer",
  "choose-rdv": "answer"
};

// Espace Gestionnaire de dossiers : préfixe de la clé de tâche → catégorie.
const RDV_PREFIXES: Array<[string, ActionCategory]> = [
  ["docs-", "documents"],
  ["apply-", "filing"],
  ["file-", "filing"],
  ["planint-", "meeting"],
  ["orient-", "meeting"],
  ["meet-", "meeting"],
  ["plan-", "meeting"],
  ["embdate-", "meeting"],
  ["intdone-", "answer"],
  ["dec-", "answer"],
  ["wait-", "answer"],
  ["rej-", "refusal"],
  ["retry-", "refusal"]
];

export function salesActionCategory(key: string): ActionCategory {
  return SALES_KEYS[key] || "outreach";
}

export function rdvTaskCategory(key: string): ActionCategory {
  return RDV_PREFIXES.find(([prefix]) => key.startsWith(prefix))?.[1] || "answer";
}

// Listes « À traiter » (audit unslop) : icône simple sans fond, en gris ;
// seul le paiement, vraiment urgent, reste en rouge.
export const actionIconClass = (category: ActionCategory) => (category === "payment" ? "text-red-600" : "text-muted");
