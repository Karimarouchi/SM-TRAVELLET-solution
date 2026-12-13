const { query } = require("../../db");

async function findByCountry(countryId) {
  const result = await query(
    `SELECT id, country_id, name, active, source, display_order, created_at, updated_at
     FROM country_universities
     WHERE country_id = $1 AND source <> 'IMPORT'
     ORDER BY display_order ASC, name ASC`,
    [countryId]
  );
  return result.rows;
}

async function findActiveByCountryIds(countryIds) {
  if (!countryIds.length) return [];
  const result = await query(
    `SELECT cu.id, cu.country_id, cu.name, c.name AS country_name
     FROM country_universities cu
     JOIN countries c ON c.id = cu.country_id
     WHERE cu.active = true AND cu.source <> 'IMPORT' AND cu.country_id = ANY($1::uuid[])
     ORDER BY c.display_order ASC, cu.display_order ASC, cu.name ASC`,
    [countryIds]
  );
  return result.rows;
}

async function findById(id) {
  const result = await query(`SELECT * FROM country_universities WHERE id = $1`, [id]);
  return result.rows[0] || null;
}

async function findByCountryAndName(countryId, name) {
  const result = await query(
    `SELECT * FROM country_universities WHERE country_id = $1 AND LOWER(name) = LOWER($2)`,
    [countryId, String(name || "").trim()]
  );
  return result.rows[0] || null;
}

// source : ADMIN = conventionnée (définie par l'admin), STUDENT = ajoutée par un
// étudiant ou un conseiller (saisie libre, non conventionnée).
async function create({ countryId, name, displayOrder = 0, active = true, source = "ADMIN" }) {
  const result = await query(
    `INSERT INTO country_universities (country_id, name, display_order, active, source, updated_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     RETURNING *`,
    [countryId, name, displayOrder, active !== false, source]
  );
  return result.rows[0];
}

async function findOrCreate({ countryId, name, active = true, source = "ADMIN" }) {
  const trimmed = String(name || "").trim();
  const existing = await findByCountryAndName(countryId, trimmed);
  // Université créée par un import d'anciens étudiants (invisible) : saisie à nouveau pour un vrai
  // dossier, elle devient une université normale de cette source.
  if (existing && existing.source === "IMPORT") {
    const promoted = await query(
      `UPDATE country_universities SET source = $2, active = $3, import_batch_id = NULL, updated_at = NOW() WHERE id = $1 RETURNING *`,
      [existing.id, source, active]
    );
    return promoted.rows[0];
  }
  if (existing) return existing;
  try {
    return await create({ countryId, name: trimmed, active, source });
  } catch (error) {
    const raced = await findByCountryAndName(countryId, trimmed);
    if (raced) return raced;
    throw error;
  }
}

async function update(id, { name, displayOrder }) {
  const result = await query(
    `UPDATE country_universities
     SET name = $1, display_order = $2, updated_at = NOW()
     WHERE id = $3
     RETURNING *`,
    [name, displayOrder, id]
  );
  return result.rows[0] || null;
}

async function setActive(id, active) {
  const result = await query(
    `UPDATE country_universities SET active = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
    [active, id]
  );
  return result.rows[0] || null;
}

// Liste proposée quand on ajoute une université : conventionnées actives +
// universités déjà saisies par d'autres (leurs documents sont connus).
async function findPickerByCountry(countryId) {
  const result = await query(
    `SELECT id, country_id, name, source
     FROM country_universities
     WHERE country_id = $1 AND ((source = 'ADMIN' AND active = true) OR source = 'STUDENT')
     ORDER BY (source = 'ADMIN') DESC, display_order ASC, name ASC`,
    [countryId]
  );
  return result.rows;
}

async function remove(id) {
  const result = await query(`DELETE FROM country_universities WHERE id = $1 RETURNING id`, [id]);
  return (result.rowCount ?? 0) > 0;
}

module.exports = {
  findByCountry,
  findActiveByCountryIds,
  findPickerByCountry,
  findById,
  findByCountryAndName,
  findOrCreate,
  create,
  update,
  setActive,
  remove
};
