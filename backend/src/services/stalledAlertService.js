const students = require("../repositories/studentRepository");
const settings = require("../repositories/settingsRepository");
const userRepo = require("../repositories/userRepository");
const emailService = require("../services/emailService");
const notificationService = require("./notificationService");
const { PIPELINE_STAGES } = require("./pipelineStage");
const { query } = require("../../db");
const logger = require("../logger");

const FREQUENCY_MS = {
  once: null, // une seule fois par période d'inactivité (renvoyé si le dossier bouge puis se bloque à nouveau)
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000
};

// Étapes où le Gestionnaire de dossiers doit agir ; les autres reviennent au conseiller.
const RDV_STAGES = new Set(["ready_to_apply", "applied", "waiting_response", "interview", "visa_preparation", "visa_submitted"]);
// Dossiers terminés, refusés, reportés ou mis en attente : pas d'alerte d'inactivité.
const EXCLUDED_STAGES = new Set(["completed", "rejected", "visa_rejected", "postponed", "visa_postponed", "on_hold"]);
const STAGE_LABEL = new Map(PIPELINE_STAGES.map((s) => [s.key, s.label]));

function daysSince(iso) {
  if (!iso) return 0;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
}

function shouldSend(lastSentAt, lastActivityAt, frequency) {
  if (!lastSentAt) return true;
  // Le dossier a bougé depuis la dernière alerte : nouvelle période d'inactivité.
  if (lastActivityAt && new Date(lastSentAt) < new Date(lastActivityAt)) return true;
  const interval = FREQUENCY_MS[frequency];
  if (interval === null || interval === undefined) return false;
  return Date.now() - new Date(lastSentAt).getTime() >= interval;
}

// Dernière vraie modification du dossier : étape de candidature, documents, entretien, paiement, note,
// traduction, mise en attente (les relances automatiques ne comptent pas).
async function lastActivityByStudent() {
  const result = await query(`
    SELECT sp.user_id AS id, sp.stalled_alert_last_sent_at AS last_sent, GREATEST(
      sp.created_at, sp.onboarding_completed_at,
      (SELECT MAX(h.changed_at) FROM application_history h WHERE h.student_id = sp.user_id),
      (SELECT MAX(a.created_at) FROM university_applications a WHERE a.student_id = sp.user_id),
      (SELECT MAX(GREATEST(d.created_at, d.submitted_at, d.reviewed_at)) FROM student_documents d WHERE d.student_id = sp.user_id),
      (SELECT MAX(GREATEST(i.created_at, i.confirmed_at, i.scheduled_at, i.completed_at)) FROM student_interviews i WHERE i.student_id = sp.user_id AND (i.scheduled_at IS NULL OR i.scheduled_at <= NOW())),
      (SELECT MAX(p.created_at) FROM student_payments p WHERE p.student_id = sp.user_id),
      (SELECT MAX(n.created_at) FROM student_notes n WHERE n.student_id = sp.user_id),
      (SELECT MAX(GREATEST(t.requested_at, t.submitted_at, t.reviewed_at)) FROM student_translations t WHERE t.student_id = sp.user_id),
      (SELECT MAX(GREATEST(sh.created_at, sh.updated_at, sh.ended_at)) FROM student_holds sh WHERE sh.student_id = sp.user_id)
    ) AS last_activity
    FROM student_profiles sp`);
  return new Map(result.rows.map((r) => [r.id, { lastActivity: r.last_activity, lastSent: r.last_sent }]));
}

// Gestionnaire qui doit agir : celui de la candidature en cours, sinon celui de l'entretien d'orientation confirmé.
async function confirmedInterviewRdv() {
  const result = await query("SELECT DISTINCT ON (student_id) student_id, rdv_id FROM student_interviews WHERE confirmed_at IS NOT NULL AND rdv_id IS NOT NULL AND status <> 'COMPLETED' ORDER BY student_id, confirmed_at DESC");
  return new Map(result.rows.map((r) => [r.student_id, r.rdv_id]));
}

// Tous les dossiers qui n'ont pas bougé depuis plus que le seuil (Paramètres), à toutes les étapes :
// notification à l'admin et à la personne qui doit agir (conseiller avant le dépôt, gestionnaire ensuite),
// plus un e-mail à l'adresse d'alerte de l'admin et à cette personne.
async function runCheck() {
  const config = await settings.getStalledAlertConfig();
  const { students: overview } = await require("./adminService").getStudentsOverview();
  const activity = await lastActivityByStudent();
  const interviewRdv = await confirmedInterviewRdv();

  for (const s of overview) {
    if (!s.isActive || EXCLUDED_STAGES.has(s.stage)) continue;
    const info = activity.get(s.id);
    const lastActivity = info?.lastActivity || s.createdAt;
    const days = daysSince(lastActivity);
    if (days < config.days) continue;
    if (!shouldSend(info?.lastSent, lastActivity, config.frequency)) continue;

    const current = (s.applications || []).find((a) => a.status !== "REJECTED" && a.status !== "CLOSED") || null;
    const rdvId = current?.rdvId || interviewRdv.get(s.id) || null;
    const responsibleId = (RDV_STAGES.has(s.stage) || (s.stage === "no_application" && interviewRdv.has(s.id))) && rdvId ? rdvId : s.assignedSalesId || null;
    const responsible = responsibleId ? await userRepo.findById(responsibleId) : null;
    const responsibleLabel = responsible ? `${responsible.prenom} ${responsible.nom}`.trim() : "personne (aucun responsable)";
    const stageLabel = STAGE_LABEL.get(s.stage) || s.stage;
    const studentName = `${s.prenom} ${s.nom}`.trim();
    const daysLabel = `${days} jour${days > 1 ? "s" : ""}`;
    const body = `Rien n'a bougé depuis ${daysLabel} · étape « ${stageLabel} » · à traiter par : ${responsibleLabel}.`;

    try {
      await notificationService.notifyAdmins({ type: "STALLED_DOSSIER", title: `Dossier sans mouvement : ${studentName}`, body, link: `/conseiller/etudiants/${s.id}` });
      if (responsible && responsible.is_active !== false) {
        const base = responsible.id === rdvId && responsible.id !== s.assignedSalesId ? `/rdv/etudiants/${s.id}` : `/conseiller/etudiants/${s.id}`;
        await notificationService.notify(responsible.id, {
          type: "STALLED_DOSSIER",
          title: `Dossier sans mouvement : ${studentName}`,
          body: `Rien n'a bougé depuis ${daysLabel} (étape « ${stageLabel} »). Faites avancer le dossier ou mettez-le en attente jusqu'à une date.`,
          link: base,
          ...(base.startsWith("/rdv") ? { coverItem: s.id, coverScope: "RDV" } : {})
        });
      }
      const recipients = new Set();
      if (config.email) recipients.add(config.email);
      if (responsible?.email && responsible.is_active !== false) recipients.add(responsible.email);
      const message = `Le dossier de ${studentName} (${s.email}) n'a pas bougé depuis ${daysLabel}.\nÉtape actuelle : ${stageLabel}.\nÀ traiter par : ${responsibleLabel}.`;
      await Promise.all(
        [...recipients].map((to) =>
          emailService.sendAlertEmail(to, `Dossier sans mouvement — ${studentName}`, message, {
            title: `Dossier sans mouvement : ${studentName}`,
            tone: "warning",
            intro: `Ce dossier n'avance plus depuis ${daysLabel}.`,
            rows: [
              ["Étudiant", studentName],
              ["E-mail", s.email],
              ["Étape actuelle", stageLabel],
              ["Sans mouvement depuis", daysLabel, { strong: true }],
              ["À traiter par", responsibleLabel]
            ],
            actionText: "Faites avancer le dossier, ou mettez-le « En attente » jusqu'à une date s'il doit patienter.",
            link: `/conseiller/etudiants/${s.id}`,
            linkLabel: "Ouvrir le dossier"
          }).catch((err) => logger.error("E-mail d'inactivité non envoyé", { to, message: err.message }))
        )
      );
      await students.markStalledAlertSent(s.id);
    } catch (error) {
      logger.error("Échec envoi alerte dossier sans mouvement", { studentId: s.id, message: error.message });
    }
  }
}

module.exports = { runCheck, lastActivityByStudent, shouldSend };
