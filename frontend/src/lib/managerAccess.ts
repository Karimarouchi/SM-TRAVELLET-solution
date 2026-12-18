import { getSession } from "@/lib/auth";

// Pages de l'admin qu'un compte Manager peut recevoir (cases à cocher côté admin).
export type ManagerPage = "dashboard" | "finance" | "users" | "vitrine" | "archive" | "whatsapp" | "rh" | "rh_employees" | "rh_leave" | "rh_attendance" | "rh_payroll" | "rh_absences" | "rh_settings" | "settings";

export const MANAGER_PAGES: Array<{ id: ManagerPage; label: string; hint: string; group?: "rh" }> = [
  { id: "dashboard", label: "Dashboard", hint: "Tableau de bord, indicateurs, pipeline" },
  { id: "finance", label: "Finance", hint: "Encaissements, charges, factures, versements" },
  { id: "users", label: "Utilisateurs", hint: "Étudiants, conseillers, gestionnaires de dossiers" },
  { id: "vitrine", label: "Vitrine", hint: "Programmes, pays, universités, avis, documents visa" },
  { id: "archive", label: "Archive", hint: "Dossiers archivés" },
  { id: "whatsapp", label: "WhatsApp", hint: "Messagerie" },
  { id: "rh", label: "RH · Tableau de bord", hint: "Alertes et vue d'ensemble RH", group: "rh" },
  { id: "rh_employees", label: "RH · Employés", hint: "Fiches, documents, contrats", group: "rh" },
  { id: "rh_leave", label: "RH · Congés", hint: "Demandes, soldes, jours fériés", group: "rh" },
  { id: "rh_attendance", label: "RH · Présences", hint: "Pointages et retards", group: "rh" },
  { id: "rh_payroll", label: "RH · Paie", hint: "Bulletins, salaires, commissions", group: "rh" },
  { id: "rh_absences", label: "RH · Absences", hint: "Certificats et absences", group: "rh" },
  { id: "rh_settings", label: "RH · Paramètres RH", hint: "Règles et réglages RH", group: "rh" },
  { id: "settings", label: "Paramètres", hint: "Paramètres de la plateforme" }
];

export function isManagerSession(): boolean {
  return Boolean(getSession()?.user.isManager);
}

/** Vrai pour l'admin (tout) ; pour un manager, seulement les pages cochées. */
export function canSeePage(page: ManagerPage): boolean {
  const user = getSession()?.user;
  if (!user?.isManager) return true;
  return (user.managerPages || []).includes(page);
}

/** Page (case à cocher) qui commande un chemin du front ; null = pas de restriction. */
export function pageOfPath(path: string): ManagerPage | ManagerPage[] | null {
  if (path.startsWith("/admin/rh/employes")) return "rh_employees";
  if (path.startsWith("/admin/rh/conges")) return "rh_leave";
  if (path.startsWith("/admin/rh/presences")) return "rh_attendance";
  if (path.startsWith("/admin/rh/paie")) return "rh_payroll";
  if (path.startsWith("/admin/rh/absences")) return "rh_absences";
  if (path.startsWith("/admin/rh/parametres")) return "rh_settings";
  if (path === "/admin/rh") return "rh";
  if (path.startsWith("/admin/finance")) return "finance";
  if (path.startsWith("/admin/users") || path.startsWith("/admin/sales")) return "users";
  if (path.startsWith("/admin/settings")) return "settings";
  if (path.startsWith("/admin/programmes") || path.startsWith("/admin/avis") || path.startsWith("/admin/visa-documents") || path.startsWith("/admin/evenements")) return "vitrine";
  if (path.startsWith("/admin/equipe")) return ["dashboard", "users"];
  if (path === "/admin" || path.startsWith("/admin/pipeline")) return "dashboard";
  if (path.startsWith("/archive")) return "archive";
  if (path.startsWith("/whatsapp")) return "whatsapp";
  return null;
}

export function pathAllowed(path: string): boolean {
  const needed = pageOfPath(path);
  if (!needed) return true;
  return (Array.isArray(needed) ? needed : [needed]).some(canSeePage);
}

export const RH_PAGES: ManagerPage[] = ["rh", "rh_employees", "rh_leave", "rh_attendance", "rh_payroll", "rh_absences", "rh_settings"];

/** Vrai si le manager a au moins une page de l'espace RH. */
export function canSeeAnyRh(): boolean {
  return RH_PAGES.some(canSeePage);
}

/** Première page où envoyer un manager quand celle demandée ne lui est pas accordée. */
export function firstAllowedPath(): string {
  const order: Array<[ManagerPage, string]> = [
    ["dashboard", "/admin"],
    ["users", "/admin/users"],
    ["finance", "/admin/finance"],
    ["rh", "/admin/rh"],
    ["rh_employees", "/admin/rh/employes"],
    ["rh_leave", "/admin/rh/conges"],
    ["rh_attendance", "/admin/rh/presences"],
    ["rh_payroll", "/admin/rh/paie"],
    ["rh_absences", "/admin/rh/absences"],
    ["rh_settings", "/admin/rh/parametres"],
    ["vitrine", "/admin/programmes"],
    ["whatsapp", "/whatsapp/prospects"],
    ["archive", "/archive"],
    ["settings", "/admin/settings"]
  ];
  return order.find(([page]) => canSeePage(page))?.[1] || "/compte";
}

/** Première page RH accessible (pour le bouton « RH » du menu). */
export function firstRhPath(): string {
  const order: Array<[ManagerPage, string]> = [
    ["rh", "/admin/rh"], ["rh_employees", "/admin/rh/employes"], ["rh_leave", "/admin/rh/conges"],
    ["rh_attendance", "/admin/rh/presences"], ["rh_payroll", "/admin/rh/paie"], ["rh_absences", "/admin/rh/absences"], ["rh_settings", "/admin/rh/parametres"]
  ];
  return order.find(([page]) => canSeePage(page))?.[1] || "/admin/rh";
}
