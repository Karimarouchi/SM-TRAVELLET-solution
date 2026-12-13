const crypto = require("crypto");
const { query, transaction } = require("../../db");
const { GOVERNORATES } = require("../config/governorates");
const logger = require("../logger");

// Import des anciens étudiants (années passées) depuis un fichier Excel, pour que les statistiques
// soient complètes : Dashboard, taux université / visa, réussite par université.
// Chaque ligne = un étudiant accepté par l'université, visa obtenu (Oui) ou refusé (Non), pour une année.
// Pas de compte de connexion, ni conseiller, ni gestionnaire, ni alerte. Un import s'annule en entier.

const MAX_ROWS = 2000;

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

const norm = (value) => String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase().replace(/\s+/g, " ");
const text = (value) => String(value ?? "").trim().replace(/\s+/g, " ");

const GENDERS = {
  MALE: ["h", "homme", "m", "masculin", "male", "garcon"],
  FEMALE: ["f", "femme", "feminin", "female", "fille"]
};
const VISA = { ACCEPTED: ["oui", "o", "yes", "y", "1", "accepte", "obtenu", "x"], REJECTED: ["non", "n", "no", "0", "refuse"] };

function parseGender(value) {
  const v = norm(value);
  if (!v) return { value: null };
  if (GENDERS.MALE.includes(v)) return { value: "MALE" };
  if (GENDERS.FEMALE.includes(v)) return { value: "FEMALE" };
  return { error: `Genre inconnu « ${text(value)} » (Homme ou Femme)` };
}

function parseVisa(value) {
  const v = norm(value);
  if (VISA.ACCEPTED.includes(v)) return { value: "ACCEPTED" };
  if (VISA.REJECTED.includes(v)) return { value: "REJECTED" };
  return { error: v ? `Visa « ${text(value)} » : écrivez Oui ou Non` : "Visa manquant (Oui ou Non)" };
}

// Toutes les dates d'un ancien étudiant = 1er juillet de son année (milieu d'année, jamais « ce mois-ci »).
const dateOfYear = (year) => `${year}-07-01T12:00:00+01:00`;

// Vérifie le fichier ligne par ligne. Rien n'est enregistré ici.
async function analyse(rawRows) {
  if (!Array.isArray(rawRows) || !rawRows.length) throw fail("Le fichier est vide.");
  if (rawRows.length > MAX_ROWS) throw fail(`Trop de lignes (${rawRows.length}) : ${MAX_ROWS} au maximum par import.`);
  const currentYear = new Date().getFullYear();

  const [countries, universities, existing] = await Promise.all([
    query("SELECT id, name FROM countries"),
    query("SELECT id, country_id, name, source FROM country_universities"),
    query(
      `SELECT u.prenom, u.nom, sp.imported_year, ua.country_id, cu.name AS university_name
       FROM student_profiles sp
       JOIN users u ON u.id = sp.user_id
       JOIN university_applications ua ON ua.student_id = sp.user_id
       JOIN country_universities cu ON cu.id = ua.university_id
       WHERE sp.imported_year IS NOT NULL`
    )
  ]);
  const countryByName = new Map(countries.rows.map((c) => [norm(c.name), c]));
  const universityByKey = new Map(universities.rows.map((u) => [`${u.country_id}|${norm(u.name)}`, u]));
  const governorateByName = new Map(GOVERNORATES.map((g) => [norm(g), g]));
  const keyOf = (prenom, nom, year, countryId, university) => [norm(prenom), norm(nom), year, countryId, norm(university)].join("|");
  const alreadyImported = new Set(existing.rows.map((r) => keyOf(r.prenom, r.nom, r.imported_year, r.country_id, r.university_name)));
  const seen = new Map();
  const newUniversities = new Map();

  const rows = rawRows.map((raw, index) => {
    const line = Number(raw?.line) || index + 2;
    const row = {
      line,
      nom: text(raw?.nom).slice(0, 100),
      prenom: text(raw?.prenom).slice(0, 100),
      region: text(raw?.region),
      genre: text(raw?.genre),
      universite: text(raw?.universite).slice(0, 200),
      pays: text(raw?.pays),
      visa: text(raw?.visa),
      annee: text(raw?.annee)
    };
    const errors = [];
    if (!row.nom) errors.push("Nom manquant");
    if (!row.prenom) errors.push("Prénom manquant");

    let governorate = null;
    if (row.region) {
      governorate = governorateByName.get(norm(row.region)) || null;
      if (!governorate) errors.push(`Région inconnue « ${row.region} »`);
    }
    const gender = parseGender(row.genre);
    if (gender.error) errors.push(gender.error);
    const visa = parseVisa(row.visa);
    if (visa.error) errors.push(visa.error);

    const year = Number(row.annee);
    if (!row.annee) errors.push("Année manquante");
    else if (!Number.isInteger(year) || year < 2000 || year > currentYear) errors.push(`Année « ${row.annee} » invalide (entre 2000 et ${currentYear})`);

    const country = row.pays ? countryByName.get(norm(row.pays)) : null;
    if (!row.pays) errors.push("Pays manquant");
    else if (!country) errors.push(`Pays inconnu « ${row.pays} » (pays de la plateforme : ${countries.rows.map((c) => c.name).sort().join(", ")})`);

    let university = null;
    let isNewUniversity = false;
    if (!row.universite) errors.push("Université manquante");
    else if (country) {
      university = universityByKey.get(`${country.id}|${norm(row.universite)}`) || null;
      if (!university) {
        isNewUniversity = true;
        newUniversities.set(`${country.id}|${norm(row.universite)}`, { countryId: country.id, country: country.name, name: row.universite });
      }
    }

    let status = errors.length ? "error" : "ok";
    let message = errors.join(" · ");
    if (status === "ok") {
      const key = keyOf(row.prenom, row.nom, year, country.id, row.universite);
      if (seen.has(key)) {
        status = "duplicate";
        message = `Même étudiant qu'à la ligne ${seen.get(key)} : ignoré`;
      } else if (alreadyImported.has(key)) {
        status = "duplicate";
        message = "Déjà importé : ignoré";
      } else {
        seen.set(key, line);
      }
    }
    return {
      ...row,
      status,
      message,
      newUniversity: isNewUniversity,
      resolved: status === "ok"
        ? { year, governorate, gender: gender.value, visaStatus: visa.value, countryId: country.id, countryName: country.name, universityId: university?.id || null, universityName: university?.name || row.universite }
        : null
    };
  });

  const count = (status) => rows.filter((r) => r.status === status).length;
  return {
    rows,
    summary: {
      total: rows.length,
      ok: count("ok"),
      errors: count("error"),
      duplicates: count("duplicate"),
      visaAccepted: rows.filter((r) => r.resolved?.visaStatus === "ACCEPTED").length,
      visaRejected: rows.filter((r) => r.resolved?.visaStatus === "REJECTED").length,
      newUniversities: [...newUniversities.values()].filter((u) => rows.some((r) => r.status === "ok" && r.resolved.countryId === u.countryId && norm(r.universite) === norm(u.name)))
    }
  };
}

// Aperçu : ce qui sera importé, ligne par ligne (sans rien enregistrer).
async function preview(body) {
  const { rows, summary } = await analyse(body?.rows);
  return { summary, rows: rows.map(({ resolved, ...row }) => row) };
}

// Import : refusé tant qu'une ligne est en erreur ; les doublons sont ignorés.
async function importRows(auth, body) {
  const { rows, summary } = await analyse(body?.rows);
  if (summary.errors) throw fail(`${summary.errors} ligne${summary.errors > 1 ? "s" : ""} en erreur : corrigez le fichier puis réimportez.`);
  const valid = rows.filter((r) => r.status === "ok");
  if (!valid.length) throw fail("Aucun nouvel étudiant à importer (toutes les lignes sont déjà importées).");
  const fileName = text(body?.fileName).slice(0, 200) || null;

  const batchId = await transaction(async (client) => {
    const batch = (await client.query(
      "INSERT INTO student_import_batches (file_name, row_count, created_by) VALUES ($1, $2, $3) RETURNING id",
      [fileName, valid.length, auth.sub]
    )).rows[0];

    const createdUniversity = new Map();
    for (const row of valid) {
      const r = row.resolved;
      let universityId = r.universityId;
      if (!universityId) {
        const key = `${r.countryId}|${norm(r.universityName)}`;
        universityId = createdUniversity.get(key);
        if (!universityId) {
          universityId = (await client.query(
            `INSERT INTO country_universities (country_id, name, display_order, active, source, import_batch_id, updated_at)
             VALUES ($1, $2, 0, false, 'IMPORT', $3, NOW()) RETURNING id`,
            [r.countryId, r.universityName, batch.id]
          )).rows[0].id;
          createdUniversity.set(key, universityId);
        }
      }

      const on = dateOfYear(r.year);
      // Pas de compte utilisable : adresse interne et mot de passe aléatoire jamais communiqués.
      const user = (await client.query(
        `INSERT INTO users (prenom, nom, email, date_naissance, password_salt, password_hash, role, email_verified, created_at)
         VALUES ($1, $2, $3, '1900-01-01', $4, $5, 'STUDENT', true, $6) RETURNING id`,
        [row.prenom, row.nom, `ancien-${crypto.randomUUID()}@import.smedutravel.invalid`, crypto.randomBytes(16).toString("hex"), crypto.randomBytes(32).toString("hex"), on]
      )).rows[0];
      await client.query(
        `INSERT INTO student_profiles (user_id, onboarding_completed, onboarding_completed_at, governorate, gender, preferred_countries, imported_year, import_batch_id)
         VALUES ($1, true, $2, $3, $4, $5, $6, $7)`,
        [user.id, on, r.governorate, r.gender, [r.countryName], r.year, batch.id]
      );
      const application = (await client.query(
        `INSERT INTO university_applications (student_id, country_id, university_id, status, decision_at, visa_status, visa_decision_at, created_at, updated_at)
         VALUES ($1, $2, $3, 'ACCEPTED', $4, $5, $4, $4, $4) RETURNING id`,
        [user.id, r.countryId, universityId, on, r.visaStatus]
      )).rows[0];
      // Historique : un visa refusé est compté dans le taux de visa (comme pour un dossier normal).
      await client.query(
        `INSERT INTO application_history (application_id, student_id, old_status, new_status, changed_by, changed_at, comment)
         VALUES ($1, $2, NULL, $3, $4, $5, $6)`,
        [application.id, user.id, r.visaStatus === "ACCEPTED" ? "VISA_ACCEPTED" : "VISA_REJECTED", auth.sub, on, `Ancien étudiant ${r.year} importé (fichier Excel).`]
      );
    }
    return batch.id;
  });

  logger.info("Anciens étudiants importés", { adminId: auth.sub, batchId, count: valid.length });
  return { batchId, imported: valid.length, duplicates: summary.duplicates, newUniversities: summary.newUniversities.length };
}

async function listBatches() {
  const { rows } = await query(
    `SELECT b.id, b.file_name, b.row_count, b.created_at, TRIM(COALESCE(u.prenom, '') || ' ' || COALESCE(u.nom, '')) AS created_by_name,
            (SELECT COUNT(*)::int FROM student_profiles sp WHERE sp.import_batch_id = b.id) AS students,
            (SELECT ARRAY_AGG(DISTINCT sp.imported_year ORDER BY sp.imported_year) FROM student_profiles sp WHERE sp.import_batch_id = b.id) AS years
     FROM student_import_batches b
     LEFT JOIN users u ON u.id = b.created_by
     ORDER BY b.created_at DESC`
  );
  return rows.map((r) => ({ id: r.id, fileName: r.file_name, rowCount: r.row_count, students: r.students, years: r.years || [], createdAt: r.created_at, createdByName: r.created_by_name || null }));
}

// Annule un import : supprime ses étudiants (et leurs candidatures), puis les universités créées par lui et plus utilisées.
async function deleteBatch(auth, batchId) {
  if (!/^[0-9a-f-]{36}$/i.test(String(batchId))) throw fail("Import introuvable.", 404);
  const removed = await transaction(async (client) => {
    const batch = (await client.query("SELECT id FROM student_import_batches WHERE id = $1", [batchId])).rows[0];
    if (!batch) throw fail("Import introuvable.", 404);
    const students = (await client.query(
      `DELETE FROM users WHERE role = 'STUDENT' AND id IN (SELECT user_id FROM student_profiles WHERE import_batch_id = $1 AND imported_year IS NOT NULL) RETURNING id`,
      [batchId]
    )).rowCount;
    await client.query(
      `DELETE FROM country_universities cu WHERE cu.import_batch_id = $1 AND cu.source = 'IMPORT'
         AND NOT EXISTS (SELECT 1 FROM university_applications ua WHERE ua.university_id = cu.id)`,
      [batchId]
    );
    await client.query("DELETE FROM student_import_batches WHERE id = $1", [batchId]);
    return students;
  });
  logger.info("Import d'anciens étudiants annulé", { adminId: auth.sub, batchId, students: removed });
  return { removed };
}

module.exports = { preview, importRows, listBatches, deleteBatch };
