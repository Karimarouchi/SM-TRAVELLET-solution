const { query } = require("../../db");

const SELECT = `
  SELECT si.*, c.name AS country_name, u.prenom, u.nom, u.email, r.prenom AS rdv_prenom, r.nom AS rdv_nom, r.email AS rdv_email, rp.phone AS rdv_phone,
         sp.target_university AS proposed_university, sp.target_field AS proposed_field
  FROM student_interviews si
  JOIN countries c ON c.id = si.country_id
  JOIN users u ON u.id = si.student_id
  LEFT JOIN student_profiles sp ON sp.user_id = si.student_id
  LEFT JOIN users r ON r.id = si.rdv_id
  LEFT JOIN sales_profiles rp ON rp.user_id = si.rdv_id`;

async function createIfMissing({ studentId, countryId, rdvId }) {
  const result = await query(
    `INSERT INTO student_interviews (student_id, country_id, rdv_id) VALUES ($1, $2, $3)
     ON CONFLICT (student_id, country_id) DO NOTHING RETURNING *`,
    [studentId, countryId, rdvId || null]
  );
  return result.rows[0] || null;
}

async function findById(id) {
  const result = await query(`${SELECT} WHERE si.id = $1`, [id]);
  return result.rows[0] || null;
}

async function listForStudent(studentId) {
  const result = await query(`${SELECT} WHERE si.student_id = $1 ORDER BY si.created_at DESC`, [studentId]);
  return result.rows;
}

async function listForRdv(rdvId) {
  const result = await query(
    `${SELECT} WHERE si.confirmed_at IS NOT NULL AND sp.closed_at IS NULL AND (si.rdv_id = $1 OR leave_handler(si.rdv_id, si.student_id, 'RDV') = $1)
     ORDER BY (si.status = 'COMPLETED'), si.created_at ASC`,
    [rdvId]
  );
  return result.rows;
}

async function listAllPending() {
  const result = await query(`${SELECT} WHERE si.status <> 'COMPLETED' AND sp.closed_at IS NULL ORDER BY si.created_at ASC`);
  return result.rows;
}

async function rdvHasStudent(rdvId, studentId) {
  const result = await query(
    "SELECT 1 FROM student_interviews WHERE student_id = $2 AND confirmed_at IS NOT NULL AND (rdv_id = $1 OR leave_handler(rdv_id, student_id, 'RDV') = $1) LIMIT 1",
    [rdvId, studentId]
  );
  return result.rowCount > 0;
}

async function update(id, fields) {
  const keys = Object.keys(fields);
  const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(", ");
  const result = await query(`UPDATE student_interviews SET ${sets} WHERE id = $1 RETURNING *`, [id, ...keys.map((k) => fields[k])]);
  return result.rows[0];
}

// Un entretien resté ouvert est clos dès qu'une université a été choisie (par le RDV ou l'admin).
async function completeOpenForStudentCountry(studentId, countryId) {
  await query(
    "UPDATE student_interviews SET status = 'COMPLETED', completed_at = NOW() WHERE student_id = $1 AND country_id = $2 AND status <> 'COMPLETED'",
    [studentId, countryId]
  );
}

// Le RDV confirmé pour accompagner l'étudiant : celui de l'entretien de ce pays, sinon le dernier confirmé.
async function findConfirmedRdvId(studentId, countryId) {
  const result = await query(
    `SELECT rdv_id FROM student_interviews
     WHERE student_id = $1 AND rdv_id IS NOT NULL AND confirmed_at IS NOT NULL
     ORDER BY (country_id = $2) DESC, confirmed_at DESC LIMIT 1`,
    [studentId, countryId || null]
  );
  return result.rows[0]?.rdv_id || null;
}

// Réattribution par l'administrateur : l'entretien suit, pour que la fiche et les prochaines candidatures restent cohérentes.
async function followRdvChange(studentId, countryId, rdvId, changedBy) {
  await query(
    "UPDATE student_interviews SET rdv_id = $3, confirmed_at = NOW(), confirmed_by = $4 WHERE student_id = $1 AND country_id = $2",
    [studentId, countryId, rdvId, changedBy]
  );
}

// Entretiens dont le conseiller n'a pas encore choisi le Gestionnaire de dossiers (action « à traiter »).
async function listAwaitingRdvChoice(studentIds = null) {
  if (Array.isArray(studentIds) && !studentIds.length) return [];
  const result = await query(
    `${SELECT} WHERE si.confirmed_at IS NULL AND si.status <> 'COMPLETED' AND sp.closed_at IS NULL
     ${Array.isArray(studentIds) ? "AND si.student_id = ANY($1::uuid[])" : ""}
     ORDER BY si.created_at ASC`,
    Array.isArray(studentIds) ? [studentIds] : []
  );
  return result.rows;
}

// Réunion d'orientation passée depuis plus de 24 h sans université saisie, rappel pas encore envoyé.
async function listChoiceReminderDue() {
  const result = await query(
    `${SELECT} WHERE si.status = 'SCHEDULED' AND si.confirmed_at IS NOT NULL AND si.rdv_id IS NOT NULL AND sp.closed_at IS NULL
       AND si.scheduled_at < NOW() - INTERVAL '24 hours' AND si.choice_reminded_at IS NULL`
  );
  return result.rows;
}

// Étudiants ayant fini l'onboarding sans aucune université (jamais), ni candidature, ni entretien d'orientation.
async function listStudentsWithoutOrientation() {
  const result = await query(
    `SELECT sp.user_id AS student_id
     FROM student_profiles sp
     JOIN users u ON u.id = sp.user_id AND u.role = 'STUDENT' AND u.is_active IS NOT FALSE
     WHERE sp.onboarding_completed
       AND NOT EXISTS (SELECT 1 FROM student_university_choices ch WHERE ch.student_id = sp.user_id)
       AND NOT EXISTS (SELECT 1 FROM university_applications a WHERE a.student_id = sp.user_id)
       AND NOT EXISTS (SELECT 1 FROM student_interviews si WHERE si.student_id = sp.user_id)`
  );
  return result.rows.map((r) => r.student_id);
}

module.exports = { findConfirmedRdvId, followRdvChange, completeOpenForStudentCountry, createIfMissing, findById, listForStudent, listForRdv, listAllPending, rdvHasStudent, update, listAwaitingRdvChoice, listChoiceReminderDue, listStudentsWithoutOrientation };
