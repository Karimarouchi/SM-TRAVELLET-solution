import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

// Date du jour (AAAA-MM-JJ) dans le fuseau de l'utilisateur, pour préremplir un champ date.
export function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Profil d'un étudiant selon le rôle : le Gestionnaire de dossiers a sa propre fiche (lecture seule).
export function studentProfilePath(role: string | undefined, studentId: string) {
  return role === "RDV" ? `/rdv/etudiants/${studentId}` : `/conseiller/etudiants/${studentId}`;
}

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Destination d'une notification selon le rôle : un lien vers une fiche étudiant est adapté à
// l'espace de l'utilisateur (conseiller, gestionnaire, admin) et une notification sans lien
// ouvre la page principale de son espace.
export function notificationHref(link: string | null | undefined, type: string | undefined, role: string | undefined): string {
  const student = String(link || "").match(/^\/(?:conseiller\/etudiants|admin\/students|rdv\/etudiants)\/([0-9a-f-]{36})(.*)$/i);
  if (student) {
    // L'admin ouvre la fiche à la même adresse que le conseiller (il n'existe pas de page « /admin/students »).
    // Les anciennes notifications enregistrées avec « /admin/students/… » sont redirigées ici aussi.
    const base = role === "RDV" ? "/rdv/etudiants" : "/conseiller/etudiants";
    return `${base}/${student[1]}${student[2] || ""}`;
  }
  if (link) return link;
  const visa = /VISA/.test(type || "");
  if (role === "RDV") return visa ? "/rdv/visas" : "/rdv";
  if (role === "SALES") return "/conseiller";
  if (role === "ADMIN") return "/admin";
  return visa ? "/documents?tab=visa" : "/espace";
}
