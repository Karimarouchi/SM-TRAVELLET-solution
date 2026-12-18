const { query } = require("../../db");

async function findByUserId(userId) {
  const result = await query(
    `SELECT sp.*,
            sc.country_id AS code_country_id,
            c.name AS code_country_name,
            sc.prefill_current_study_level AS code_prefill_current_study_level,
            sc.prefill_target_level AS code_prefill_target_level,
            sc.prefill_level_id AS code_prefill_level_id,
            sc.prefill_phone AS code_prefill_phone
     FROM student_profiles sp
     LEFT JOIN sales_codes sc ON sc.id = sp.activation_code_id
     LEFT JOIN countries c ON c.id = sc.country_id
     WHERE sp.user_id = $1`,
    [userId]
  );
  return result.rows[0] || null;
}

async function ensureProfile(userId) {
  const existing = await findByUserId(userId);
  if (existing) return existing;
  const created = await query(
    `INSERT INTO student_profiles (user_id) VALUES ($1) RETURNING *`,
    [userId]
  );
  return created.rows[0];
}

async function setGovernorate(userId, governorate) {
  const result = await query("UPDATE student_profiles SET governorate = $2 WHERE user_id = $1 RETURNING *", [userId, governorate || null]);
  return result.rows[0];
}

async function setGender(userId, gender) {
  const result = await query("UPDATE student_profiles SET gender = $2 WHERE user_id = $1 RETURNING *", [userId, gender]);
  return result.rows[0];
}

async function updateOnboarding(userId, fields) {
  const result = await query(
    `UPDATE student_profiles SET
      phone = $2,
      nationality = $3,
      residence_country = $4,
      city = $5,
      current_study_level = $6,
      last_diploma = $7,
      study_field = $8,
      current_institution = $9,
      diploma_year = $10,
      preferred_countries = $11,
      preferred_city = $12,
      target_level = $13,
      target_field = $14,
      target_intake = $15,
      target_university = $16,
      annual_budget = $17,
      funding_mode = $18,
      language_level = $19,
      language_level_french = $20,
      language_level_english = $21,
      language_test = $22,
      language_test_french = $23,
      language_test_english = $24,
      language_test_french_other = $25,
      language_test_english_other = $26,
      has_passport = $27,
      visa_already_requested = $28,
      available_documents = $29,
      passport_number = $30,
      passport_expires_on = $31,
      language_level_german = $32,
      language_level_italian = $33,
      language_level_spanish = $34,
      language_tests_extra = $35::jsonb,
      target_level_id = $36,
      onboarding_completed = TRUE,
      onboarding_completed_at = NOW(),
      updated_at = NOW()
     WHERE user_id = $1
     RETURNING *`,
    [
      userId,
      fields.phone,
      fields.nationality,
      fields.residenceCountry,
      fields.city,
      fields.currentStudyLevel,
      fields.lastDiploma,
      fields.studyField,
      fields.currentInstitution || null,
      fields.diplomaYear || null,
      fields.preferredCountries,
      fields.preferredCity || null,
      fields.targetLevel,
      fields.targetField,
      fields.targetIntake,
      fields.targetUniversity || null,
      fields.annualBudget,
      fields.fundingMode,
      fields.languageLevel,
      fields.languageLevelFrench,
      fields.languageLevelEnglish,
      fields.languageTest || null,
      fields.languageTestFrench || null,
      fields.languageTestEnglish || null,
      fields.languageTestFrenchOther || null,
      fields.languageTestEnglishOther || null,
      fields.hasPassport,
      fields.visaAlreadyRequested,
      fields.availableDocuments || null,
      fields.passportNumber || null,
      fields.passportExpiresOn || null,
      fields.languageLevelGerman || null,
      fields.languageLevelItalian || null,
      fields.languageLevelSpanish || null,
      JSON.stringify(fields.languageTestsExtra || {}),
      fields.targetLevelId || null
    ]
  );
  return result.rows[0];
}

async function applyActivationCode(userId, { activationCodeId, assignedSalesId, preferredCountries, currentStudyLevel, targetLevel, targetLevelId, phone }) {
  const result = await query(
    `UPDATE student_profiles
     SET activation_code_id = $2,
         assigned_sales_id = $3,
         preferred_countries = CASE WHEN cardinality($4::text[]) > 0 THEN $4 ELSE preferred_countries END,
         current_study_level = COALESCE(NULLIF($5, ''), current_study_level),
         target_level = COALESCE(NULLIF($6, ''), target_level),
         target_level_id = COALESCE(NULLIF($7, ''), target_level_id),
         phone = COALESCE(NULLIF(phone, ''), NULLIF($8, '')),
         updated_at = NOW()
     WHERE user_id = $1
     RETURNING *`,
    [userId, activationCodeId, assignedSalesId, preferredCountries, currentStudyLevel || "", targetLevel || "", targetLevelId || "", phone || ""]
  );
  return result.rows[0] || null;
}

async function setDestination(userId, { preferredCountries, targetLevel, targetLevelId }) {
  const result = await query(
    `UPDATE student_profiles
     SET preferred_countries = $2,
         target_level = $3,
         target_level_id = $4,
         updated_at = NOW()
     WHERE user_id = $1
     RETURNING *`,
    [userId, preferredCountries, targetLevel || "", targetLevelId || null]
  );
  return result.rows[0] || null;
}

async function setDossierStage(userId, stage) {
  const result = await query(
    `UPDATE student_profiles SET dossier_stage = $2, updated_at = NOW() WHERE user_id = $1 RETURNING *`,
    [userId, stage]
  );
  return result.rows[0] || null;
}

async function assignSales(studentUserId, salesUserId) {
  const result = await query(
    `UPDATE student_profiles
     SET assigned_sales_id = $2, updated_at = NOW()
     WHERE user_id = $1
     RETURNING *`,
    [studentUserId, salesUserId]
  );
  return result.rows[0] || null;
}

// Recherche sur nom/prénom/email — évite de renvoyer toute la liste d'un
// coup dès que le nombre d'étudiants grandit.
function searchClause(search, paramIndex) {
  if (!search) return { clause: "", params: [] };
  return {
    clause: `AND (u.prenom ILIKE $${paramIndex} OR u.nom ILIKE $${paramIndex} OR u.email ILIKE $${paramIndex})`,
    params: [`%${search}%`]
  };
}

async function listForSales(salesUserId, { page = 1, pageSize = 50, search = "" } = {}) {
  const offset = (page - 1) * pageSize;
  const { clause, params } = searchClause(search, 3);
  const result = await query(
    `SELECT u.id, u.prenom, u.nom, u.email, u.date_naissance, u.created_at, u.avatar_url,
            sp.onboarding_completed, sp.assigned_sales_id, sp.residence_country,
            sp.target_field, sp.phone, sp.city, sp.current_study_level, sp.preferred_countries,
            CASE WHEN sp.assigned_sales_id IS DISTINCT FROM $1 THEN TRIM(so.prenom || ' ' || so.nom) END AS cover_owner_name,
            COUNT(*) OVER()::int AS total_count
     FROM student_profiles sp
     JOIN users u ON u.id = sp.user_id
     LEFT JOIN users so ON so.id = sp.assigned_sales_id
     WHERE (sp.assigned_sales_id = $1 OR leave_handler(sp.assigned_sales_id, sp.user_id, 'SALES') = $1) AND sp.closed_at IS NULL ${clause}
     ORDER BY u.created_at DESC
     LIMIT $2 OFFSET $${3 + params.length}`,
    [salesUserId, pageSize, ...params, offset]
  );
  return { rows: result.rows, total: result.rows[0]?.total_count ?? 0 };
}

async function listAll({ page = 1, pageSize = 50, search = "" } = {}) {
  const offset = (page - 1) * pageSize;
  const { clause, params } = searchClause(search, 2);
  const result = await query(
    `SELECT u.id, u.prenom, u.nom, u.email, u.date_naissance, u.created_at, u.role, u.avatar_url,
            sp.onboarding_completed, sp.onboarding_completed_at, sp.assigned_sales_id,
            sp.residence_country, sp.target_field, sp.phone, sp.city, sp.current_study_level,
            sp.governorate, sp.gender,
            sp.preferred_countries, sp.imported_year,
            COUNT(*) OVER()::int AS total_count
     FROM users u
     LEFT JOIN student_profiles sp ON sp.user_id = u.id
     WHERE u.role = 'STUDENT' AND sp.closed_at IS NULL ${clause}
     ORDER BY u.created_at DESC
     LIMIT $1 OFFSET $${2 + params.length}`,
    [pageSize, ...params, offset]
  );
  return { rows: result.rows, total: result.rows[0]?.total_count ?? 0 };
}

// Vue d'ensemble pour l'admin : un étudiant par ligne avec son statut de
// compte (actif/bloqué) et son étape de dossier, sans pagination — cette
// page est pensée pour un pilotage global (pipeline/tableau/cartes), pas
// pour une liste paginée comme listAll.
async function listAllOverview() {
  const result = await query(
    `SELECT u.id, u.prenom, u.nom, u.email, u.created_at, u.is_active, u.avatar_url, u.date_naissance,
            sp.onboarding_completed, sp.onboarding_completed_at, sp.assigned_sales_id,
            sp.dossier_stage, sp.residence_country, sp.target_field, sp.phone, sp.city,
            sp.governorate, sp.gender, sp.target_intake,
            sp.current_study_level, sp.preferred_countries,
            sp.has_passport, sp.passport_expires_on, sp.imported_year,
            sal.prenom AS sales_prenom, sal.nom AS sales_nom
     FROM users u
     LEFT JOIN student_profiles sp ON sp.user_id = u.id
     LEFT JOIN users sal ON sal.id = sp.assigned_sales_id
     WHERE u.role = 'STUDENT' AND sp.closed_at IS NULL
     ORDER BY u.created_at DESC`
  );
  return result.rows;
}

// Étudiants ayant terminé l'onboarding mais n'ayant encore aucune
// candidature active (statut "Sans candidature" du pipeline admin) — utilisé
// par l'alerte de relance automatique.
async function findStalledNoApplication() {
  const result = await query(
    `SELECT u.id, u.prenom, u.nom, u.email, sp.onboarding_completed_at, sp.stalled_alert_last_sent_at,
            sp.assigned_sales_id, sal.prenom AS sales_prenom, sal.nom AS sales_nom, sal.email AS sales_email
     FROM users u
     JOIN student_profiles sp ON sp.user_id = u.id
     LEFT JOIN users sal ON sal.id = sp.assigned_sales_id
     LEFT JOIN university_applications ua ON ua.student_id = u.id AND ua.status != 'CLOSED'
     WHERE u.role = 'STUDENT'
       AND sp.closed_at IS NULL
       AND sp.onboarding_completed = TRUE
       AND ua.id IS NULL`
  );
  return result.rows;
}

// Transfère en une fois tous les étudiants d'un conseiller vers un autre —
// utilisé quand on remplace un sales (bloqué juste après) sans laisser ses
// dossiers en cours sans personne pour les suivre.
async function reassignAllFromSales(fromSalesId, toSalesId) {
  const result = await query(
    `UPDATE student_profiles SET assigned_sales_id = $2, updated_at = NOW() WHERE assigned_sales_id = $1`,
    [fromSalesId, toSalesId]
  );
  return result.rowCount;
}

async function markStalledAlertSent(userId) {
  await query(
    `UPDATE student_profiles SET stalled_alert_last_sent_at = NOW() WHERE user_id = $1`,
    [userId]
  );
}

// Numéro normalisé comme ceux de WhatsApp (chiffres seuls, sans "00", 216
// ajouté aux numéros tunisiens à 8 chiffres) : "+216 55 480 282",
// "0021655480282" et "55480282" sont reconnus comme le même numéro.
async function findStudentIdByPhone(normalizedPhone, excludeUserId = null) {
  const result = await query(
    `SELECT sp.user_id
     FROM student_profiles sp
     JOIN users u ON u.id = sp.user_id
     WHERE u.role = 'STUDENT'
       AND sp.phone IS NOT NULL AND sp.phone <> ''
       AND ($2::uuid IS NULL OR sp.user_id <> $2)
       AND (
         CASE
           WHEN length(regexp_replace(regexp_replace(sp.phone, '[^0-9]', '', 'g'), '^00', '')) = 8
             THEN '216' || regexp_replace(regexp_replace(sp.phone, '[^0-9]', '', 'g'), '^00', '')
           ELSE regexp_replace(regexp_replace(sp.phone, '[^0-9]', '', 'g'), '^00', '')
         END
       ) = $1
     LIMIT 1`,
    [normalizedPhone, excludeUserId]
  );
  return result.rows[0]?.user_id || null;
}

async function setPhone(userId, phone) {
  await query("UPDATE student_profiles SET phone = $2, updated_at = NOW() WHERE user_id = $1", [userId, phone]);
}

// Clôture / réactivation d'un étudiant (il sort du processus → archive).
async function closeStudent(userId, closedBy, reason) {
  const result = await query(
    "UPDATE student_profiles SET closed_at = NOW(), closed_by = $2, closed_reason = $3, updated_at = NOW() WHERE user_id = $1 RETURNING *",
    [userId, closedBy || null, reason || null]
  );
  return result.rows[0] || null;
}

async function reopenStudent(userId) {
  const result = await query(
    "UPDATE student_profiles SET closed_at = NULL, closed_by = NULL, closed_reason = NULL, updated_at = NOW() WHERE user_id = $1 RETURNING *",
    [userId]
  );
  return result.rows[0] || null;
}

// Étudiants clôturés, visibles dans l'archive (Sales : les siens ; RDV : ceux qu'il suit ; Admin : tous).
async function listClosed(auth) {
  const params = [];
  let scope = "TRUE";
  if (auth.role === "SALES") {
    params.push(auth.sub);
    scope = `(sp.assigned_sales_id = $1 OR leave_handler(sp.assigned_sales_id, sp.user_id, 'SALES') = $1)`;
  } else if (auth.role === "RDV") {
    params.push(auth.sub);
    scope = `EXISTS (SELECT 1 FROM university_applications ua WHERE ua.student_id = u.id AND (ua.assigned_rdv_id = $1 OR leave_handler(ua.assigned_rdv_id, ua.student_id, 'RDV') = $1))`;
  }
  const result = await query(
    `SELECT u.id, u.prenom, u.nom, u.email, u.avatar_url,
            sp.closed_at, sp.closed_reason, sp.phone, sp.nationality, sp.residence_country,
            sp.assigned_sales_id, sal.prenom AS sales_prenom, sal.nom AS sales_nom,
            cb.prenom AS closed_by_prenom, cb.nom AS closed_by_nom
     FROM users u
     JOIN student_profiles sp ON sp.user_id = u.id
     LEFT JOIN users sal ON sal.id = sp.assigned_sales_id
     LEFT JOIN users cb ON cb.id = sp.closed_by
     WHERE u.role = 'STUDENT' AND sp.closed_at IS NOT NULL AND ${scope}
     ORDER BY sp.closed_at DESC`,
    params
  );
  return result.rows;
}

module.exports = {
  closeStudent,
  reopenStudent,
  listClosed,
  ensureProfile,
  findByUserId,
  setPhone,
  findStudentIdByPhone,
  applyActivationCode,
  setDestination,
  setDossierStage,
  updateOnboarding,
  setGender,
  setGovernorate,
  assignSales,
  listForSales,
  listAll,
  listAllOverview,
  findStalledNoApplication,
  markStalledAlertSent,
  reassignAllFromSales
};
