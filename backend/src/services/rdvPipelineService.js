const appRepo = require("../repositories/universityApplicationRepository");
const interviewRepo = require("../repositories/studentInterviewRepository");
const { query } = require("../../db");
const { stageForStudent } = require("./pipelineStage");
const { authRoles } = require("../security/rbac");

// Pipeline du Gestionnaire de dossiers : tous les étudiants qu'il suit et l'étape où ils en sont,
// y compris ceux qui attendent l'entretien d'orientation (aucune candidature pour l'instant).

async function studentRows(ids) {
  if (!ids.length) return [];
  const result = await query(
    `SELECT u.id, u.prenom, u.nom, u.email, u.is_active, u.avatar_url,
            sp.onboarding_completed, sal.prenom AS sales_prenom, sal.nom AS sales_nom
     FROM users u
     LEFT JOIN student_profiles sp ON sp.user_id = u.id
     LEFT JOIN users sal ON sal.id = sp.assigned_sales_id
     WHERE u.id = ANY($1::uuid[]) AND sp.closed_at IS NULL
     ORDER BY u.prenom, u.nom`,
    [ids]
  );
  return result.rows;
}

async function applicationsOf(studentIds) {
  if (!studentIds.length) return [];
  const result = await query(
    `SELECT ua.id, ua.student_id, ua.country_id, ua.status, ua.visa_status, ua.postponed_kind, ua.translation_done_at, ua.updated_at,
            c.name AS country_name, cu.name AS university_name
     FROM university_applications ua
     JOIN countries c ON c.id = ua.country_id
     JOIN country_universities cu ON cu.id = ua.university_id
     WHERE ua.student_id = ANY($1::uuid[]) AND ua.status != 'CLOSED'
     ORDER BY ua.updated_at DESC`,
    [studentIds]
  );
  return result.rows;
}

// Entretiens d'orientation qui font compter l'étudiant chez le Gestionnaire (même règle
// pour sa pipeline, sa recherche et la colonne « Affectation » de l'admin) :
// un entretien en cours compte toujours ; un entretien terminé ne compte plus si le
// dossier en cours de l'étudiant est suivi par un autre Gestionnaire.
async function countedInterviews(rdvUserId, assigned, interviews) {
  const assignedIds = new Set(assigned.map((a) => a.student_id));
  const doneOnly = [...new Set(interviews.filter((i) => i.status === "COMPLETED" && !assignedIds.has(i.student_id)).map((i) => i.student_id))];
  const elsewhere = await appRepo.studentsFollowedElsewhere(rdvUserId, doneOnly);
  return interviews.filter((i) => i.status !== "COMPLETED" || assignedIds.has(i.student_id) || !elsewhere.has(i.student_id));
}

// Étudiants comptés chez le Gestionnaire uniquement par leur entretien d'orientation
// (aucune candidature chez lui) : un par étudiant, l'entretien en cours d'abord.
async function orientationOnly(rdvUserId) {
  const [assigned, all] = await Promise.all([appRepo.listForRdv(rdvUserId), interviewRepo.listForRdv(rdvUserId)]);
  const assignedIds = new Set(assigned.map((a) => a.student_id));
  const byStudent = new Map();
  for (const interview of await countedInterviews(rdvUserId, assigned, all)) {
    if (assignedIds.has(interview.student_id)) continue;
    const current = byStudent.get(interview.student_id);
    if (!current || (current.status === "COMPLETED" && interview.status !== "COMPLETED")) byStudent.set(interview.student_id, interview);
  }
  return [...byStudent.values()];
}

async function getMine(auth, rdvUserId) {
  // Un admin n'a pas de portefeuille propre : sa pipeline complète est celle de l'espace admin.
  // Il peut en revanche consulter celle d'un Gestionnaire précis (rdvUserId).
  const target = rdvUserId && authRoles(auth).includes("ADMIN") ? rdvUserId : auth.sub;
  if (target === auth.sub && !authRoles(auth).includes("RDV")) return { students: [] };

  const [assigned, allInterviews] = await Promise.all([appRepo.listForRdv(target), interviewRepo.listForRdv(target)]);
  const interviews = await countedInterviews(target, assigned, allInterviews);

  // Étudiants suivis : candidatures qui lui sont confiées + entretiens d'orientation confirmés pour lui.
  const followed = [...new Set([...assigned.map((a) => a.student_id), ...interviews.map((i) => i.student_id)])];
  // Toutes leurs candidatures en cours, même celles pas encore transmises (documents en traduction).
  const activeApps = await applicationsOf(followed);

  const byStudent = new Map();
  for (const app of activeApps) {
    const list = byStudent.get(app.student_id) || [];
    list.push(app);
    byStudent.set(app.student_id, list);
  }
  const interviewByStudent = new Map();
  for (const interview of interviews) {
    const current = interviewByStudent.get(interview.student_id);
    // Priorité à l'entretien encore ouvert.
    if (!current || (current.status === "COMPLETED" && interview.status !== "COMPLETED")) interviewByStudent.set(interview.student_id, interview);
  }

  const ids = [...new Set([...byStudent.keys(), ...interviewByStudent.keys()])];
  const rows = await studentRows(ids);

  const blockedKeys = await require("./paymentService").blockedVisaKeys();
  const registrationKeys = await require("./paymentService").blockedRegistrationKeys();
  const inTranslation = await require("../repositories/translationRepository").studentsWithPending(ids);
  const holdUntil = await require("../repositories/studentHoldRepository").activeUntilByStudent(ids);
  const students = rows.map((row) => {
    const studentApps = byStudent.get(row.id) || [];
    const interview = interviewByStudent.get(row.id) || null;
    const onHold = holdUntil.has(row.id);
    let stage = stageForStudent({ onboardingCompleted: Boolean(row.onboarding_completed), onHold }, studentApps, blockedKeys, registrationKeys, inTranslation.has(row.id));
    if (!onHold && !studentApps.length && interview && interview.status !== "COMPLETED") stage = "orientation";
    return {
      id: row.id,
      prenom: row.prenom,
      nom: row.nom,
      email: row.email,
      avatarUrl: row.avatar_url || "",
      isActive: row.is_active !== false,
      assignedSalesName: row.sales_prenom ? `${row.sales_prenom} ${row.sales_nom}` : null,
      stage,
      holdUntil: holdUntil.get(row.id) || null,
      interview: interview
        ? { id: interview.id, status: interview.status, countryName: interview.country_name, scheduledAt: interview.scheduled_at || null }
        : null,
      applications: studentApps.map((app) => ({
        id: app.id,
        countryName: app.country_name,
        universityName: app.university_name,
        status: app.status,
        visaStatus: app.visa_status,
        rdvName: null,
        updatedAt: app.updated_at ? new Date(app.updated_at).toISOString() : null
      }))
    };
  });

  return { students };
}

module.exports = { getMine, orientationOnly };
