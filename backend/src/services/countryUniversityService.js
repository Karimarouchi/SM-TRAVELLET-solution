const universityRepo = require("../repositories/countryUniversityRepository");
const countryRepo = require("../repositories/countryRepository");

function fail(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function dto(row) {
  if (!row) return null;
  return {
    id: row.id,
    countryId: row.country_id,
    name: row.name,
    active: row.active,
    partner: row.source === "ADMIN",
    displayOrder: row.display_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function normalizeName(rawName) {
  const name = String(rawName || "").trim();
  if (!name) throw fail("Le nom de l'université est obligatoire.", 400);
  if (name.length < 2 || name.length > 200) {
    throw fail("Le nom de l'université doit contenir entre 2 et 200 caractères.", 400);
  }
  if (!/^[\p{L}\p{N} .,'()+\-&/]+$/u.test(name)) {
    throw fail("L'université contient des caractères non autorisés.", 400);
  }
  return name;
}

async function assertCountryExists(countryId) {
  const country = await countryRepo.findById(countryId);
  if (!country) throw fail("Pays introuvable.", 404);
  return country;
}

async function listByCountry(countryId) {
  await assertCountryExists(countryId);
  const rows = await universityRepo.findByCountry(countryId);
  return rows.map(dto);
}

async function listActiveForCountryIds(countryIds) {
  const rows = await universityRepo.findActiveByCountryIds(countryIds);
  return rows.map((row) => ({ id: row.id, countryId: row.country_id, countryName: row.country_name, name: row.name }));
}

async function createUniversity(countryId, payload) {
  await assertCountryExists(countryId);
  const name = normalizeName(payload.name);
  const existing = await universityRepo.findByCountryAndName(countryId, name);
  // Université créée par un import d'anciens étudiants (invisible) : elle devient l'université conventionnée,
  // et les anciens étudiants restent rattachés à elle dans les statistiques.
  if (existing && existing.source === "IMPORT") {
    const promoted = await require("../../db").query(
      `UPDATE country_universities SET name = $2, source = 'ADMIN', active = true, display_order = $3, import_batch_id = NULL, updated_at = NOW()
       WHERE id = $1 RETURNING *`,
      [existing.id, name, Number(payload.displayOrder) || 0]
    );
    return dto(promoted.rows[0]);
  }
  if (existing) {
    throw fail("Cette université existe déjà pour ce pays.", 409);
  }
  const row = await universityRepo.create({ countryId, name, displayOrder: Number(payload.displayOrder) || 0 });
  return dto(row);
}

async function updateUniversity(id, payload) {
  const existing = await universityRepo.findById(id);
  if (!existing) throw fail("Université introuvable.", 404);

  const name = payload.name !== undefined ? normalizeName(payload.name) : existing.name;
  if (name !== existing.name) {
    const owner = await universityRepo.findByCountryAndName(existing.country_id, name);
    if (owner && owner.id !== id) throw fail("Cette université existe déjà pour ce pays.", 409);
  }

  const row = await universityRepo.update(id, {
    name,
    displayOrder: payload.displayOrder !== undefined ? Number(payload.displayOrder) : existing.display_order
  });
  return dto(row);
}

// Une université saisie par un étudiant peut être rendue conventionnée (et
// inversement) : ses documents deviennent alors définis par l'admin.
async function setPartner(id, partner) {
  const existing = await universityRepo.findById(id);
  if (!existing) throw fail("Université introuvable.", 404);
  return dto(await universityRepo.setPartner(id, Boolean(partner)));
}

async function setActive(id, active) {
  const existing = await universityRepo.findById(id);
  if (!existing) throw fail("Université introuvable.", 404);
  const row = await universityRepo.setActive(id, Boolean(active));
  return dto(row);
}

async function removeUniversity(id) {
  const existing = await universityRepo.findById(id);
  if (!existing) throw fail("Université introuvable.", 404);
  await universityRepo.remove(id);
  return { success: true, id };
}

module.exports = {
  listByCountry,
  listActiveForCountryIds,
  createUniversity,
  updateUniversity,
  setActive,
  setPartner,
  removeUniversity,
  sanitizeName: normalizeName
};
