const { query } = require("../../db");

// Historique des modifications de la fiche étudiant par l'équipe.
// changes : [{ label, oldValue, newValue }] ; seules les vraies différences sont enregistrées.
async function record(studentId, auth, role, changes) {
  const clean = (value) => {
    const text = value === null || value === undefined ? "" : String(value).trim();
    return text ? text.slice(0, 500) : null;
  };
  for (const change of changes) {
    const oldValue = clean(change.oldValue);
    const newValue = clean(change.newValue);
    if ((oldValue || "") === (newValue || "")) continue;
    await query(
      `INSERT INTO student_profile_changes (student_id, changed_by, changed_by_role, field_label, old_value, new_value)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [studentId, auth?.sub || null, role || null, change.label, oldValue, newValue]
    );
  }
}

async function listForStudent(studentId) {
  const result = await query(
    `SELECT pc.id, pc.changed_at, pc.changed_by_role, pc.field_label, pc.old_value, pc.new_value,
            TRIM(COALESCE(u.prenom, '') || ' ' || COALESCE(u.nom, '')) AS changed_by_name
     FROM student_profile_changes pc
     LEFT JOIN users u ON u.id = pc.changed_by
     WHERE pc.student_id = $1
     ORDER BY pc.changed_at DESC
     LIMIT 300`,
    [studentId]
  );
  return result.rows.map((r) => ({
    id: r.id,
    changedAt: r.changed_at,
    changedByName: r.changed_by_name || null,
    changedByRole: r.changed_by_role || null,
    field: r.field_label,
    oldValue: r.old_value,
    newValue: r.new_value
  }));
}

module.exports = { record, listForStudent };
