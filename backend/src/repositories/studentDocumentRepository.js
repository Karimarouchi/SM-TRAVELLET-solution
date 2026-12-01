const { query } = require("../../db");

async function findActiveRequirementsByCountryNames(names) {
  const lower = (names || []).map((n) => String(n).trim().toLowerCase()).filter(Boolean);
  if (!lower.length) return [];
  const result = await query(
    `SELECT dr.id, dr.name, dr.description, dr.required, dr.accepted_file_types, dr.display_order,
            c.id AS country_id, c.name AS country_name, c.display_order AS country_display_order
     FROM document_requirements dr
     JOIN countries c ON c.id = dr.country_id
     WHERE dr.active = true AND c.active = true AND dr.category = 'DOSSIER' AND dr.university_id IS NULL AND LOWER(c.name) = ANY($1::text[])
     ORDER BY c.display_order ASC, dr.display_order ASC, dr.name ASC`,
    [lower]
  );
  return result.rows;
}

async function listFiledStudyDocuments(studentId) {
  const result = await query(
    `SELECT sd.id, sd.original_filename, sd.stored_filename, sd.mime_type, sd.file_url, sd.file_size, sd.status,
            dr.name, cu.name AS university_name
     FROM student_documents sd
     JOIN document_requirements dr ON dr.id = sd.document_requirement_id
     LEFT JOIN country_universities cu ON cu.id = dr.university_id
     WHERE sd.student_id = $1 AND sd.stored_filename IS NOT NULL AND dr.category <> 'VISA'
     ORDER BY dr.name ASC`,
    [studentId]
  );
  return result.rows;
}

async function findFiledStudyDocument(studentId, documentId) {
  const result = await query(
    `SELECT sd.*, dr.name
     FROM student_documents sd
     JOIN document_requirements dr ON dr.id = sd.document_requirement_id
     WHERE sd.id = $1 AND sd.student_id = $2 AND sd.stored_filename IS NOT NULL AND dr.category <> 'VISA'`,
    [documentId, studentId]
  );
  return result.rows[0] || null;
}

async function findStudentDocumentsByRequirementIds(studentId, requirementIds) {
  if (!requirementIds.length) return [];
  const result = await query(
    `SELECT * FROM student_documents WHERE student_id = $1 AND document_requirement_id = ANY($2::uuid[])`,
    [studentId, requirementIds]
  );
  return result.rows;
}

async function upsertForRequirementIds(studentId, requirementIds, { fileUrl, originalFilename, storedFilename, mimeType, fileSize }) {
  const rows = [];
  for (const reqId of requirementIds) {
    const result = await query(
      `INSERT INTO student_documents
         (student_id, document_requirement_id, file_url, original_filename, stored_filename, mime_type, file_size, status, submitted_at, rejection_reason, reviewed_at, reviewed_by, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'SUBMITTED', NOW(), NULL, NULL, NULL, NOW())
       ON CONFLICT (student_id, document_requirement_id)
       DO UPDATE SET file_url = $3, original_filename = $4, stored_filename = $5, mime_type = $6, file_size = $7,
                      status = 'SUBMITTED', submitted_at = NOW(), rejection_reason = NULL, reviewed_at = NULL, reviewed_by = NULL, updated_at = NOW()
       RETURNING *`,
      [studentId, reqId, fileUrl, originalFilename, storedFilename, mimeType, fileSize]
    );
    rows.push(result.rows[0]);
  }
  return rows;
}

async function updateStatusForRequirementIds(studentId, requirementIds, status, reviewerId, reason) {
  if (!requirementIds.length) return [];
  const result = await query(
    `UPDATE student_documents
     SET status = $3,
         rejection_reason = $4,
         reviewed_by = $5,
         reviewed_at = NOW(),
         updated_at = NOW()
     WHERE student_id = $1 AND document_requirement_id = ANY($2::uuid[])
     RETURNING *`,
    [studentId, requirementIds, status, reason || null, reviewerId]
  );
  return result.rows;
}

// Vérité brute pour le calcul READY_TO_APPLY : statut de chaque document
// obligatoire ET actif d'un pays, indépendamment de la fusion par nom
// utilisée pour l'affichage étudiant.
async function findRequiredActiveStatusesForCountry(countryId, studentId) {
  const result = await query(
    `SELECT dr.id, COALESCE(sd.status, 'PENDING') AS status
     FROM document_requirements dr
     LEFT JOIN student_documents sd ON sd.document_requirement_id = dr.id AND sd.student_id = $2
     WHERE dr.country_id = $1 AND dr.required = true AND dr.active = true AND dr.category = 'DOSSIER' AND dr.university_id IS NULL`,
    [countryId, studentId]
  );
  return result.rows;
}

// Documents spécifiques aux universités visées : une ligne par document et par
// université (jamais fusionnés entre universités).
async function findActiveRequirementsByUniversityIds(universityIds) {
  if (!universityIds.length) return [];
  const result = await query(
    `SELECT dr.id, dr.name, dr.description, dr.required, dr.accepted_file_types, dr.display_order,
            dr.university_id, cu.name AS university_name,
            c.id AS country_id, c.name AS country_name
     FROM document_requirements dr
     JOIN country_universities cu ON cu.id = dr.university_id
     JOIN countries c ON c.id = dr.country_id
     WHERE dr.active = true AND dr.category = 'DOSSIER' AND dr.university_id = ANY($1::uuid[])
     ORDER BY cu.name ASC, dr.display_order ASC, dr.name ASC`,
    [universityIds]
  );
  return result.rows;
}

// Documents de CETTE candidature : lignes du pays (non fusionnées avec un autre
// pays) et documents propres à cette université, avec le statut réel de l'étudiant.
async function listDossierStatusesForDeposit(countryId, universityId, studentId) {
  const result = await query(
    `SELECT dr.name, dr.required, dr.university_id, cu.name AS university_name,
            COALESCE(sd.status, 'PENDING') AS status, sd.original_filename
     FROM document_requirements dr
     LEFT JOIN country_universities cu ON cu.id = dr.university_id
     LEFT JOIN student_documents sd ON sd.document_requirement_id = dr.id AND sd.student_id = $3
     WHERE dr.active = true AND dr.category = 'DOSSIER'
       AND ((dr.university_id IS NULL AND dr.country_id = $1) OR dr.university_id = $2)
     ORDER BY (dr.university_id IS NOT NULL), dr.display_order ASC, dr.name ASC`,
    [countryId, universityId, studentId]
  );
  return result.rows;
}

// Statut des documents obligatoires propres à UNE université pour un étudiant.
async function findRequiredActiveStatusesForUniversity(universityId, studentId) {
  const result = await query(
    `SELECT dr.id, COALESCE(sd.status, 'PENDING') AS status
     FROM document_requirements dr
     LEFT JOIN student_documents sd ON sd.document_requirement_id = dr.id AND sd.student_id = $2
     WHERE dr.university_id = $1 AND dr.required = true AND dr.active = true AND dr.category = 'DOSSIER'`,
    [universityId, studentId]
  );
  return result.rows;
}

// Équivalent VISA de findActiveRequirementsByCountryNames, mais scopé à un
// seul pays (celui de la candidature) plutôt qu'à la liste des pays
// préférés — un dossier visa ne concerne qu'un seul pays à la fois.
async function findActiveVisaRequirementsByCountryId(countryId) {
  const result = await query(
    `SELECT dr.id, dr.name, dr.description, dr.required, dr.accepted_file_types, dr.display_order,
            c.id AS country_id, c.name AS country_name
     FROM document_requirements dr
     JOIN countries c ON c.id = dr.country_id
     WHERE dr.active = true AND c.active = true AND dr.category = 'VISA' AND dr.university_id IS NULL AND dr.country_id = $1
     ORDER BY dr.display_order ASC, dr.name ASC`,
    [countryId]
  );
  return result.rows;
}

// Vérité brute pour le gate "documents visa validés avant dépôt" côté RDV.
async function findRequiredActiveVisaStatusesForCountry(countryId, studentId) {
  const result = await query(
    `SELECT dr.id, COALESCE(sd.status, 'PENDING') AS status
     FROM document_requirements dr
     LEFT JOIN student_documents sd ON sd.document_requirement_id = dr.id AND sd.student_id = $2
     WHERE dr.country_id = $1 AND dr.required = true AND dr.active = true AND dr.category = 'VISA' AND dr.university_id IS NULL`,
    [countryId, studentId]
  );
  return result.rows;
}

// Fichier déposé + ce qu'il faut pour décider qui peut le consulter :
// l'étudiant, son conseiller, et si le RDV demandeur suit un de ses dossiers.
async function findFileForAccess(storedFilename, userId) {
  const result = await query(
    `SELECT sd.student_id, sd.stored_filename, sd.mime_type, sd.original_filename,
            sp.assigned_sales_id,
            EXISTS (
              SELECT 1 FROM university_applications ua
              WHERE ua.student_id = sd.student_id
                AND (ua.assigned_rdv_id = $2 OR leave_handler(ua.assigned_rdv_id, ua.student_id, 'RDV') = $2)
            ) OR EXISTS (
              SELECT 1 FROM student_interviews si
              WHERE si.student_id = sd.student_id AND si.confirmed_at IS NOT NULL
                AND (si.rdv_id = $2 OR leave_handler(si.rdv_id, si.student_id, 'RDV') = $2)
            ) AS rdv_assigned
     FROM (
       SELECT student_id, stored_filename, mime_type, original_filename FROM student_documents
       UNION ALL
       SELECT student_id, stored_filename, mime_type, original_filename FROM student_translations
     ) sd
     LEFT JOIN student_profiles sp ON sp.user_id = sd.student_id
     WHERE sd.stored_filename = $1
     LIMIT 1`,
    [storedFilename, userId]
  );
  return result.rows[0] || null;
}

module.exports = {
  findFileForAccess,
  findActiveRequirementsByCountryNames,
  findActiveRequirementsByUniversityIds,
  findRequiredActiveStatusesForUniversity,
  findRequiredActiveStatusesForCountry,
  listDossierStatusesForDeposit,
  listFiledStudyDocuments,
  findFiledStudyDocument,
  findStudentDocumentsByRequirementIds,
  upsertForRequirementIds,
  updateStatusForRequirementIds,
  findActiveVisaRequirementsByCountryId,
  findRequiredActiveVisaStatusesForCountry
};
