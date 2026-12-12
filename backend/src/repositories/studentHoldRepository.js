const { query } = require("../../db");

// Mise en attente active : pas terminée et date de reprise pas encore atteinte.
// (À la date, le dossier revient tout seul, même avant le passage de la tâche horaire qui la clôture.)
const ACTIVE = "h.ended_at IS NULL AND h.until_on > CURRENT_DATE";

const SELECT = `
  SELECT h.*, h.until_on::text AS until_day,
         c.prenom AS created_by_prenom, c.nom AS created_by_nom, c.role AS created_by_role
  FROM student_holds h
  LEFT JOIN users c ON c.id = h.created_by`;

async function findActive(studentId) {
  const result = await query(`${SELECT} WHERE h.student_id = $1 AND ${ACTIVE}`, [studentId]);
  return result.rows[0] || null;
}

// Ligne non terminée, même si la date est atteinte (pour modifier la date ou la clôturer).
async function findOpen(studentId) {
  const result = await query(`${SELECT} WHERE h.student_id = $1 AND h.ended_at IS NULL`, [studentId]);
  return result.rows[0] || null;
}

// Étudiants actuellement en attente (ids), éventuellement limités à une liste.
async function activeStudentIds(studentIds = null) {
  if (Array.isArray(studentIds) && !studentIds.length) return new Set();
  const result = await query(
    `SELECT h.student_id FROM student_holds h WHERE ${ACTIVE}${Array.isArray(studentIds) ? " AND h.student_id = ANY($1::uuid[])" : ""}`,
    Array.isArray(studentIds) ? [studentIds] : []
  );
  return new Set(result.rows.map((r) => r.student_id));
}

// Date de reprise par étudiant en attente (pour l'affichage dans les listes).
async function activeUntilByStudent(studentIds = null) {
  if (Array.isArray(studentIds) && !studentIds.length) return new Map();
  const result = await query(
    `SELECT h.student_id, h.until_on::text AS until_day FROM student_holds h WHERE ${ACTIVE}${Array.isArray(studentIds) ? " AND h.student_id = ANY($1::uuid[])" : ""}`,
    Array.isArray(studentIds) ? [studentIds] : []
  );
  return new Map(result.rows.map((r) => [r.student_id, r.until_day]));
}

async function create({ studentId, untilOn, reason, createdBy }) {
  const result = await query(
    `INSERT INTO student_holds (student_id, until_on, reason, created_by, updated_by) VALUES ($1, $2, $3, $4, $4) RETURNING *`,
    [studentId, untilOn, reason, createdBy]
  );
  return result.rows[0];
}

async function update(id, { untilOn, reason, updatedBy }) {
  const result = await query(
    `UPDATE student_holds SET until_on = $2, reason = $3, updated_by = $4, updated_at = NOW(), reminder_sent_at = NULL WHERE id = $1 RETURNING *`,
    [id, untilOn, reason, updatedBy]
  );
  return result.rows[0];
}

async function end(id, { endedBy = null, kind }) {
  const result = await query(
    `UPDATE student_holds SET ended_at = NOW(), ended_by = $2, end_kind = $3 WHERE id = $1 AND ended_at IS NULL RETURNING *`,
    [id, endedBy, kind]
  );
  return result.rows[0] || null;
}

// Reprise dans 7 jours ou moins, rappel pas encore envoyé.
async function listReminderDue(daysAhead = 7) {
  const result = await query(
    `${SELECT} WHERE ${ACTIVE} AND h.reminder_sent_at IS NULL AND h.until_on <= CURRENT_DATE + $1::int`,
    [daysAhead]
  );
  return result.rows;
}

async function markReminded(id) {
  await query("UPDATE student_holds SET reminder_sent_at = NOW() WHERE id = $1", [id]);
}

// Date de reprise atteinte : à clôturer (retour du dossier + notifications).
async function listExpired() {
  const result = await query(`${SELECT} WHERE h.ended_at IS NULL AND h.until_on <= CURRENT_DATE`);
  return result.rows;
}

async function listForStudent(studentId) {
  const result = await query(`${SELECT} WHERE h.student_id = $1 ORDER BY h.created_at DESC`, [studentId]);
  return result.rows;
}

module.exports = { findActive, findOpen, activeStudentIds, activeUntilByStudent, create, update, end, listReminderDue, markReminded, listExpired, listForStudent };
