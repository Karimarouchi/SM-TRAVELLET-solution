const { query } = require("../../db");

async function findById(id) {
  const result = await query("SELECT * FROM university_applications WHERE id = $1", [id]);
  return result.rows[0] || null;
}

async function listForStudent(studentId) {
  const result = await query(
    `SELECT ua.*, c.name AS country_name, cu.name AS university_name, p.title AS programme_title,
            rdv.prenom AS rdv_prenom, rdv.nom AS rdv_nom, rdv.email AS rdv_email, rp.phone AS rdv_phone
     FROM university_applications ua
     JOIN countries c ON c.id = ua.country_id
     JOIN country_universities cu ON cu.id = ua.university_id
     LEFT JOIN programmes p ON p.id = ua.programme_id
     LEFT JOIN users rdv ON rdv.id = ua.assigned_rdv_id
     LEFT JOIN sales_profiles rp ON rp.user_id = ua.assigned_rdv_id
     WHERE ua.student_id = $1
     ORDER BY ua.created_at DESC`,
    [studentId]
  );
  return result.rows;
}

async function findActiveForStudent(studentId) {
  // "Active" = pas encore clôturée ni refusée sans suite (REJECTED reste
  // visible tant que le Sales n'a pas explicitement CLOSED ou réouvert).
  const result = await query(
    `SELECT ua.*, c.name AS country_name, cu.name AS university_name, p.title AS programme_title
     FROM university_applications ua
     JOIN countries c ON c.id = ua.country_id
     JOIN country_universities cu ON cu.id = ua.university_id
     LEFT JOIN programmes p ON p.id = ua.programme_id
     WHERE ua.student_id = $1 AND ua.status NOT IN ('CLOSED')
     ORDER BY ua.created_at DESC`,
    [studentId]
  );
  return result.rows;
}

// translationPending : la candidature attend la fin de la traduction des documents
// (translation_done_at vide) avant de partir chez le Gestionnaire de dossiers.
async function create({ studentId, countryId, universityId, programmeId, salesId, choiceId, fieldOfStudy, translationPending = false }) {
  const result = await query(
    `INSERT INTO university_applications (student_id, country_id, university_id, programme_id, sales_id, choice_id, field_of_study, status, translation_done_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'READY_TO_APPLY', CASE WHEN $8::boolean THEN NULL ELSE NOW() END, NOW())
     RETURNING *`,
    [studentId, countryId, universityId, programmeId || null, salesId || null, choiceId || null, fieldOfStudy || "", Boolean(translationPending)]
  );
  return result.rows[0];
}

// Les documents d'études sont communs à toutes les candidatures : traduits une fois, ils le restent.
async function hasTranslatedApplication(studentId) {
  const result = await query(
    "SELECT 1 FROM university_applications WHERE student_id = $1 AND translation_done_at IS NOT NULL LIMIT 1",
    [studentId]
  );
  return result.rowCount > 0;
}

async function remove(id) {
  const result = await query("DELETE FROM university_applications WHERE id = $1 RETURNING id", [id]);
  return result.rows[0] || null;
}

async function update(id, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return findById(id);
  const setClauses = keys.map((k, i) => `${k} = $${i + 2}`).join(", ");
  const result = await query(
    `UPDATE university_applications SET ${setClauses}, updated_at = NOW() WHERE id = $1 RETURNING *`,
    [id, ...keys.map((k) => fields[k])]
  );
  return result.rows[0] || null;
}

// Sans toucher updated_at : voir la célébration n'est pas une activité sur le dossier.
async function markCelebrated(id, kind) {
  const visa = kind === "visa";
  await query(
    `UPDATE university_applications
     SET university_celebrated_at = COALESCE(university_celebrated_at, NOW())${visa ? ", visa_celebrated_at = COALESCE(visa_celebrated_at, NOW())" : ""}
     WHERE id = $1`,
    [id]
  );
}

async function listForRdv(rdvUserId) {
  const result = await query(
    `SELECT ua.*, c.name AS country_name, cu.name AS university_name, p.title AS programme_title,
            u.prenom AS student_prenom, u.nom AS student_nom, u.email AS student_email,
            -- Dossier d'un Gestionnaire de dossiers en congé, confié à $1 en remplacement.
            CASE WHEN ua.assigned_rdv_id IS DISTINCT FROM $1 THEN TRIM(ro.prenom || ' ' || ro.nom) END AS cover_owner_name
     FROM university_applications ua
     JOIN countries c ON c.id = ua.country_id
     JOIN country_universities cu ON cu.id = ua.university_id
     JOIN users u ON u.id = ua.student_id
     LEFT JOIN programmes p ON p.id = ua.programme_id
     LEFT JOIN users ro ON ro.id = ua.assigned_rdv_id
     WHERE (ua.assigned_rdv_id = $1 OR leave_handler(ua.assigned_rdv_id, ua.student_id, 'RDV') = $1)
       -- Un dossier clôturé ne garde pas l'étudiant chez $1 quand son dossier en
       -- cours est suivi par un autre Gestionnaire de dossiers (sinon l'étudiant
       -- serait compté chez les deux). Si son parcours s'est terminé ici, il reste.
       AND NOT (
         ua.status = 'CLOSED'
         AND NOT EXISTS (
           SELECT 1 FROM university_applications mine
           WHERE mine.student_id = ua.student_id AND mine.status <> 'CLOSED'
             AND (mine.assigned_rdv_id = $1 OR leave_handler(mine.assigned_rdv_id, mine.student_id, 'RDV') = $1))
         AND EXISTS (
           SELECT 1 FROM university_applications other
           WHERE other.student_id = ua.student_id AND other.status <> 'CLOSED'
             AND other.assigned_rdv_id IS NOT NULL AND other.assigned_rdv_id <> $1)
       )
     ORDER BY ua.updated_at DESC`,
    [rdvUserId]
  );
  return result.rows;
}

// Étudiants dont le dossier en cours est suivi par un autre Gestionnaire que $1
// (et aucun dossier en cours chez $1) : ils ne comptent pas chez $1.
async function studentsFollowedElsewhere(rdvUserId, studentIds) {
  if (!studentIds.length) return new Set();
  const result = await query(
    `SELECT DISTINCT o.student_id FROM university_applications o
     WHERE o.student_id = ANY($2::uuid[]) AND o.status <> 'CLOSED'
       AND o.assigned_rdv_id IS NOT NULL AND o.assigned_rdv_id <> $1
       AND NOT EXISTS (
         SELECT 1 FROM university_applications m
         WHERE m.student_id = o.student_id AND m.status <> 'CLOSED'
           AND (m.assigned_rdv_id = $1 OR leave_handler(m.assigned_rdv_id, m.student_id, 'RDV') = $1))`,
    [rdvUserId, studentIds]
  );
  return new Set(result.rows.map((row) => row.student_id));
}

// Réattribution : les dossiers clôturés de l'étudiant suivent le nouveau Gestionnaire.
async function moveClosedForStudent(studentId, fromRdvId, toRdvId) {
  const result = await query(
    `UPDATE university_applications SET assigned_rdv_id = $3
     WHERE student_id = $1 AND assigned_rdv_id = $2 AND status = 'CLOSED'
     RETURNING id, status`,
    [studentId, fromRdvId, toRdvId]
  );
  return result.rows;
}

async function countActiveForRdv(rdvUserId) {
  const result = await query(
    `SELECT COUNT(*)::int AS count FROM university_applications
     WHERE assigned_rdv_id = $1 AND status NOT IN ('CLOSED', 'REJECTED', 'POSTPONED')`,
    [rdvUserId]
  );
  return result.rows[0].count;
}

async function addHistory({ applicationId, studentId, oldStatus, newStatus, changedBy, comment }) {
  const result = await query(
    `INSERT INTO application_history (application_id, student_id, old_status, new_status, changed_by, comment)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [applicationId || null, studentId, oldStatus || null, newStatus, changedBy || null, comment || null]
  );
  return result.rows[0];
}

async function listHistoryForStudent(studentId) {
  const result = await query(
    `SELECT h.*, u.prenom AS changed_by_prenom, u.nom AS changed_by_nom
     FROM application_history h
     LEFT JOIN users u ON u.id = h.changed_by
     WHERE h.student_id = $1
     ORDER BY h.changed_at DESC`,
    [studentId]
  );
  return result.rows;
}

async function listArchived(auth, filters = {}) {
  const params = [];
  const conditions = [];

  // Role-based scoping
  if (auth.role === "SALES") {
    params.push(auth.sub);
    conditions.push(`(ua.sales_id = $${params.length} OR leave_handler(ua.sales_id, ua.student_id, 'SALES') = $${params.length})`);
  } else if (auth.role === "RDV") {
    params.push(auth.sub);
    conditions.push(`(ua.assigned_rdv_id = $${params.length} OR leave_handler(ua.assigned_rdv_id, ua.student_id, 'RDV') = $${params.length})`);
  }

  // Les étudiants clôturés (compte sorti du processus) ont leur propre section ; on ne
  // les mélange pas avec les candidatures archivées.
  conditions.push(`sp.closed_at IS NULL`);

  // Un étudiant ENCORE ACTIF (au moins une candidature vivante) ne va PAS à l'archive pour
  // une candidature refusée/clôturée isolée. Il n'est archivé que si son dossier est complété,
  // OU si toutes ses candidatures sont mortes (aucune active en cours).
  // « vivante » = statut hors (CLOSED, REJECTED, POSTPONED).
  conditions.push(`(
    sp.dossier_stage = 'COMPLETED'
    OR (
      (
        ua.status IN ('CLOSED', 'REJECTED')
        OR (
          ua.status = 'POSTPONED'
          AND ua.postponed_at < NOW() - INTERVAL '24 hours'
          AND (ua.retry_on IS NULL OR ua.retry_on > (CURRENT_DATE + INTERVAL '1 month')::date)
        )
      )
      AND NOT EXISTS (
        SELECT 1 FROM university_applications live
        WHERE live.student_id = ua.student_id
          AND live.status NOT IN ('CLOSED', 'REJECTED', 'POSTPONED')
      )
    )
  )`);

  // Optional filters for Admin
  if (filters.salesId) {
    params.push(filters.salesId);
    conditions.push(`ua.sales_id = $${params.length}`);
  }
  if (filters.countryId) {
    params.push(filters.countryId);
    conditions.push(`ua.country_id = $${params.length}`);
  }
  if (filters.search) {
    params.push(`%${filters.search.toLowerCase()}%`);
    conditions.push(`(LOWER(stu.prenom) LIKE $${params.length} OR LOWER(stu.nom) LIKE $${params.length} OR LOWER(stu.email) LIKE $${params.length})`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const result = await query(
    `SELECT
       ua.id,
       ua.student_id,
       ua.country_id,
       ua.university_id,
       ua.sales_id,
       ua.assigned_rdv_id,
       ua.status,
       ua.visa_status,
       ua.applied_at,
       ua.decision_at,
       ua.updated_at,
       ua.postponed_kind,
       ua.postponed_at,
       ua.retry_on,
       ua.retry_intake,
       sp.dossier_stage,
       sp.nationality,
       sp.residence_country,
       sp.phone AS student_phone,
       c.name AS country_name,
       cu.name AS university_name,
       stu.prenom AS student_prenom,
       stu.nom AS student_nom,
       stu.email AS student_email,
       stu.avatar_url AS student_avatar_url,
       sal.prenom AS sales_prenom,
       sal.nom AS sales_nom,
       rdv.prenom AS rdv_prenom,
       rdv.nom AS rdv_nom
     FROM university_applications ua
     JOIN users stu ON stu.id = ua.student_id
     LEFT JOIN student_profiles sp ON sp.user_id = ua.student_id
     JOIN countries c ON c.id = ua.country_id
     JOIN country_universities cu ON cu.id = ua.university_id
     LEFT JOIN users sal ON sal.id = ua.sales_id
     LEFT JOIN users rdv ON rdv.id = ua.assigned_rdv_id
     ${where}
     ORDER BY COALESCE(ua.decision_at, ua.updated_at) DESC`,
    params
  );
  return result.rows;
}

async function findRecentSuccesses(days = 7) {
  const result = await query(
    `SELECT ua.*, 
            c.name AS country_name, cu.name AS university_name, 
            stu.prenom AS student_prenom, stu.nom AS student_nom,
            sal.prenom AS sales_prenom, sal.nom AS sales_nom
     FROM university_applications ua
     JOIN countries c ON c.id = ua.country_id
     JOIN country_universities cu ON cu.id = ua.university_id
     JOIN users stu ON stu.id = ua.student_id
     LEFT JOIN users sal ON sal.id = ua.sales_id
     WHERE ua.updated_at >= NOW() - ($1::int * INTERVAL '1 day')
       AND (ua.status = 'ACCEPTED' OR ua.visa_status = 'ACCEPTED')
     ORDER BY ua.updated_at DESC
     LIMIT 50`,
    [Math.max(0, Number.parseInt(days, 10) || 0)]
  );
  return result.rows;
}

// Toutes les candidatures actives (non clôturées), pour construire la vue
// pipeline admin — un étudiant peut en avoir plusieurs (une par pays visé).
// Candidatures acceptées dont le dossier visa n'est pas encore ouvert.
async function listAcceptedWithoutVisa() {
  const result = await query("SELECT * FROM university_applications WHERE status = 'ACCEPTED' AND visa_status IS NULL");
  return result.rows;
}

// Relances de paiement visa arrivées à échéance : 4 jours après le dernier contact, ou à la date choisie.
async function listPaymentFollowupsDue(days) {
  const result = await query(
    `SELECT ua.*, u.prenom AS student_prenom, u.nom AS student_nom
     FROM university_applications ua JOIN users u ON u.id = ua.student_id
     WHERE ((ua.status = 'ACCEPTED' AND ua.visa_status IS NULL) OR ua.status = 'READY_TO_APPLY') AND ua.payment_contacted_at IS NOT NULL
       AND ua.payment_followup_notified_at IS NULL
       AND ((ua.payment_followup_on IS NOT NULL AND ua.payment_followup_on <= CURRENT_DATE)
         OR (ua.payment_followup_on IS NULL AND ua.payment_contacted_at <= NOW() - ($1::int * INTERVAL '1 day')))`,
    [days]
  );
  return result.rows;
}

async function listAllActive() {
  const result = await query(
    `SELECT ua.id, ua.student_id, ua.country_id, ua.status, ua.visa_status, ua.updated_at, ua.decision_at, ua.assigned_rdv_id,
            ua.translation_done_at, ua.university_id, c.name AS country_name, cu.name AS university_name,
            (cu.source = 'ADMIN') AS conventionnee,
            NULLIF(TRIM(CONCAT(r.prenom, ' ', r.nom)), '') AS rdv_name
     FROM university_applications ua
     JOIN countries c ON c.id = ua.country_id
     JOIN country_universities cu ON cu.id = ua.university_id
     LEFT JOIN users r ON r.id = ua.assigned_rdv_id
     WHERE ua.status != 'CLOSED'
     ORDER BY ua.updated_at DESC`
  );
  return result.rows;
}

// Dossiers reportés dont la date de relance approche (rappel au RDV, une seule fois).
async function listRetryDue(daysAhead = 7) {
  const result = await query(
    `SELECT ua.*, cu.name AS university_name, c.name AS country_name,
            u.prenom AS student_prenom, u.nom AS student_nom
     FROM university_applications ua
     JOIN countries c ON c.id = ua.country_id
     JOIN country_universities cu ON cu.id = ua.university_id
     JOIN users u ON u.id = ua.student_id
     WHERE ua.status = 'POSTPONED' AND ua.retry_on IS NOT NULL
       AND ua.retry_on <= CURRENT_DATE + $1::int
       AND ua.retry_reminder_sent_at IS NULL`,
    [daysAhead]
  );
  return result.rows;
}

// Dossiers reportés dont la date de nouvelle tentative est atteinte, pas encore signalés.
async function listRetryReached() {
  const result = await query(
    `SELECT ua.*, cu.name AS university_name, c.name AS country_name,
            u.prenom AS student_prenom, u.nom AS student_nom
     FROM university_applications ua
     JOIN countries c ON c.id = ua.country_id
     JOIN country_universities cu ON cu.id = ua.university_id
     JOIN users u ON u.id = ua.student_id
     WHERE ua.status = 'POSTPONED' AND ua.retry_on IS NOT NULL
       AND ua.retry_on <= CURRENT_DATE
       AND ua.retry_due_notified_at IS NULL`
  );
  return result.rows;
}

async function countVisaObtainedThisMonth() {
  const result = await query(
    `SELECT COUNT(*)::int AS count
     FROM university_applications
     WHERE visa_status = 'ACCEPTED'
       AND visa_decision_at >= date_trunc('month', NOW())`
  );
  return result.rows[0].count;
}

async function findAcceptedWithoutRdv() {
  const result = await query(
    `SELECT ua.*, c.name AS country_name, cu.name AS university_name,
            stu.prenom AS student_prenom, stu.nom AS student_nom
     FROM university_applications ua
     JOIN countries c ON c.id = ua.country_id
     JOIN country_universities cu ON cu.id = ua.university_id
     JOIN users stu ON stu.id = ua.student_id
     WHERE ua.status = 'ACCEPTED' AND ua.assigned_rdv_id IS NULL
       -- Anciens étudiants importés : statistiques seulement, aucun dossier à attribuer.
       AND NOT EXISTS (SELECT 1 FROM student_profiles sp WHERE sp.user_id = ua.student_id AND sp.imported_year IS NOT NULL)
     ORDER BY COALESCE(ua.decision_at, ua.updated_at) ASC`
  );
  return result.rows;
}

// Candidatures « prêtes à postuler » (pas encore déposées) d'un étudiant, affectées à ce Gestionnaire de dossiers.
async function listReadyForRdv(rdvUserId, studentId) {
  const result = await query(
    `SELECT * FROM university_applications
     WHERE (assigned_rdv_id = $1 OR leave_handler(assigned_rdv_id, student_id, 'RDV') = $1) AND student_id = $2 AND status = 'READY_TO_APPLY'`,
    [rdvUserId, studentId]
  );
  return result.rows;
}

// Dossiers visa (déposés ou non) dont le rendez-vous ambassade est enregistré et pas encore tranché.
async function listWithEmbassyAppointment() {
  const result = await query(
    `SELECT ua.*, u.prenom AS student_prenom, u.nom AS student_nom
     FROM university_applications ua
     JOIN users u ON u.id = ua.student_id
     WHERE ua.status = 'ACCEPTED'
       AND COALESCE(ua.visa_status, '') NOT IN ('ACCEPTED', 'REJECTED')
       AND ua.visa_embassy_appointment_at IS NOT NULL`
  );
  return result.rows;
}

// Dossiers en attente de réponse dont l'université les étudie demain (rappel unique, sans entretien déjà prévu).
async function listStudyDateTomorrow() {
  const result = await query(
    `SELECT ua.*, cu.name AS university_name, u.prenom AS student_prenom, u.nom AS student_nom
     FROM university_applications ua
     JOIN users u ON u.id = ua.student_id
     JOIN country_universities cu ON cu.id = ua.university_id
     WHERE ua.status = 'WAITING_UNIVERSITY_RESPONSE' AND ua.study_date = CURRENT_DATE + 1
       AND ua.study_reminded_for IS DISTINCT FROM ua.study_date`
  );
  return result.rows;
}

async function listAcceptedWithAppointment() {
  const result = await query(
    `SELECT ua.*, c.name AS country_name, cu.name AS university_name,
            u.prenom AS student_prenom, u.nom AS student_nom, sp.phone AS student_phone
     FROM university_applications ua
     JOIN users u ON u.id = ua.student_id
     LEFT JOIN student_profiles sp ON sp.user_id = ua.student_id
     JOIN countries c ON c.id = ua.country_id
     JOIN country_universities cu ON cu.id = ua.university_id
     WHERE ua.status = 'ACCEPTED'
       AND COALESCE(ua.visa_status, '') NOT IN ('SUBMITTED', 'ACCEPTED', 'REJECTED')
       AND (ua.visa_prep_meeting_at IS NOT NULL OR ua.visa_embassy_appointment_at IS NOT NULL)`
  );
  return result.rows;
}

async function rdvHasStudent(rdvUserId, studentId) {
  const result = await query(
    "SELECT 1 FROM university_applications WHERE (assigned_rdv_id = $1 OR leave_handler(assigned_rdv_id, student_id, 'RDV') = $1) AND student_id = $2 LIMIT 1",
    [rdvUserId, studentId]
  );
  return result.rowCount > 0;
}

module.exports = {
  markCelebrated,
  hasTranslatedApplication,
  listAcceptedWithAppointment,
  listStudyDateTomorrow,
  listWithEmbassyAppointment,
  rdvHasStudent,
  listReadyForRdv,
  findById,
  remove,
  listForStudent,
  findActiveForStudent,
  create,
  update,
  listForRdv,
  moveClosedForStudent,
  studentsFollowedElsewhere,
  countActiveForRdv,
  addHistory,
  listHistoryForStudent,
  listArchived,
  findRecentSuccesses,
  findAcceptedWithoutRdv,
  listAcceptedWithoutVisa,
  listPaymentFollowupsDue,
  listAllActive,
  listRetryDue,
  listRetryReached,
  countVisaObtainedThisMonth
};
