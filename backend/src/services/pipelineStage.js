// Étapes du pipeline d'un étudiant, partagées par l'admin et l'espace conseiller.

const PIPELINE_STAGES = [
  { key: "onboarding", label: "Onboarding en cours" },
  { key: "in_translation", label: "Documents en traduction" },
  { key: "registration_blocked", label: "Bloqué · paiement non réglé · tranche 1" },
  { key: "ready_to_apply", label: "Prêt à postuler" },
  { key: "applied", label: "Candidature déposée" },
  { key: "waiting_response", label: "En attente de l'université" },
  { key: "interview", label: "Entretien" },
  { key: "accepted", label: "Accepté par l'université" },
  { key: "visa_payment_blocked", label: "Bloqué · paiement non réglé · tranche 2" },
  { key: "visa_preparation", label: "Visa en préparation" },
  { key: "visa_submitted", label: "Visa déposé" },
  { key: "completed", label: "Visa obtenu · Dossier terminé" },
  { key: "rejected", label: "Candidature refusée" },
  { key: "visa_rejected", label: "Visa refusé" },
  { key: "postponed", label: "Candidature reportée" },
  { key: "visa_postponed", label: "Visa reporté" },
  { key: "on_hold", label: "En attente" },
  { key: "no_application", label: "Onboarding terminé, sans candidature" }
];

// Candidature qui donne l'étape de l'étudiant : la plus récente qui n'est pas refusée.
// « Candidature refusée » n'apparaît que si toutes ses candidatures le sont.
function currentApplication(applications) {
  return applications.find((app) => app.status !== "REJECTED") || applications[0] || null;
}

function computeStage(student, latestApp) {
  if (!student.onboardingCompleted) return "onboarding";
  if (!latestApp) return "no_application";
  if (latestApp.status === "POSTPONED") return latestApp.postponed_kind === "VISA" ? "visa_postponed" : "postponed";
  if (latestApp.status === "REJECTED") return "rejected";
  if (latestApp.status === "ACCEPTED") {
    if (latestApp.visa_status === "ACCEPTED") return "completed";
    if (latestApp.visa_status === "REJECTED") return "visa_rejected";
    if (latestApp.visa_status === "SUBMITTED") return "visa_submitted";
    if (latestApp.visa_status === "PREPARATION") return "visa_preparation";
    // Tranche visa non réglée : le dossier visa reste fermé (calculé par l'appelant).
    if (latestApp.visa_payment_blocked) return "visa_payment_blocked";
    return "accepted";
  }
  if (["INTERVIEW_REQUIRED", "INTERVIEW_SCHEDULED", "INTERVIEW_COMPLETED"].includes(latestApp.status)) return "interview";
  if (latestApp.status === "WAITING_UNIVERSITY_RESPONSE") return "waiting_response";
  if (latestApp.status === "APPLIED") return "applied";
  if (latestApp.status === "READY_TO_APPLY" && !latestApp.translation_done_at) return "in_translation";
  return "ready_to_apply";
}

// Marque la candidature acceptée dont le dossier visa est bloqué par le paiement (clés « étudiant:pays »).
function flagPaymentBlocked(app, blockedKeys) {
  if (!app || !blockedKeys || app.status !== "ACCEPTED" || app.visa_status) return app;
  return blockedKeys.has(`${app.student_id}:${app.country_id}`) ? { ...app, visa_payment_blocked: true } : app;
}

// Étape d'un étudiant : s'il a une candidature acceptée dont le dossier visa est bloqué par le paiement,
// il apparaît dans « Bloqué · paiement non réglé » (et seulement là), même s'il a une autre candidature plus avancée.
// Tranche 1 non soldée : un étudiant prêt à postuler est bloqué (visible seulement côté inscriptions universitaires).
// Étapes d'avant le dépôt de candidature : une traduction demandée et pas encore validée y prime
// (elle bloque le dépôt). Un dossier déjà déposé, accepté… ne recule pas dans le pipeline.
const PRE_APPLICATION_STAGES = new Set(["no_application", "ready_to_apply", "registration_blocked", "in_translation"]);

function stageForStudent(student, apps, blockedKeys, registrationKeys, pendingTranslation = false) {
  // Dossier mis en attente jusqu'à une date : une seule étape, quelle que soit sa situation (il y revient à la date).
  if (student.onHold) return "on_hold";
  const blocked = student.onboardingCompleted && apps.some((a) => a.status === "ACCEPTED" && !a.visa_status && blockedKeys && blockedKeys.has(`${a.student_id}:${a.country_id}`));
  if (blocked) return "visa_payment_blocked";
  const regBlocked = student.onboardingCompleted && apps.some((a) => a.status === "READY_TO_APPLY" && a.translation_done_at && registrationKeys && registrationKeys.has(`${a.student_id}:${a.country_id}`));
  const stage = regBlocked ? "registration_blocked" : computeStage(student, currentApplication(apps));
  if (pendingTranslation && student.onboardingCompleted && PRE_APPLICATION_STAGES.has(stage)) return "in_translation";
  return stage;
}

module.exports = { PIPELINE_STAGES, computeStage, currentApplication, flagPaymentBlocked, stageForStudent };
