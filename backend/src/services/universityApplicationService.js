const appRepo = require("../repositories/universityApplicationRepository");
const countryRepo = require("../repositories/countryRepository");
const universityRepo = require("../repositories/countryUniversityRepository");
const countryUniversityService = require("./countryUniversityService");
const choiceRepo = require("../repositories/universityChoiceRepository");
const choiceService = require("./universityChoiceService");
const interviewService = require("./studentInterviewService");
const interviewRepo = require("../repositories/studentInterviewRepository");
const paymentService = require("./paymentService");
const paymentRepo = require("../repositories/paymentRepository");
const studentDocRepo = require("../repositories/studentDocumentRepository");
const studentRepo = require("../repositories/studentRepository");
const userRepo = require("../repositories/userRepository");
const userRoleRepo = require("../repositories/userRoleRepository");
const notificationService = require("./notificationService");
const emailService = require("./emailService");
const googleCalendar = require("./googleCalendarService");
const commissionService = require("./commissionService");
const logger = require("../logger");
const secretBox = require("../security/secretBox");
const translationRepo = require("../repositories/translationRepository");
const { canViewStudent } = require("../security/studentView");
const { canAccessStudent, canAccessApplication, handlesApplication, authRoles } = require("../security/rbac");

function fail(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// Colonne DATE : pg la renvoie à minuit local, on garde le jour sans décalage de fuseau.
function dateOnly(value) {
  if (!value) return null;
  if (typeof value === "string") return value.slice(0, 10);
  const pad = (n) => String(n).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

function dto(row) {
  if (!row) return null;
  return {
    id: row.id,
    studentId: row.student_id,
    countryId: row.country_id,
    countryName: row.country_name,
    universityId: row.university_id,
    universityName: row.university_name,
    choiceId: row.choice_id || null,
    fieldOfStudy: row.field_of_study || "",
    programmeId: row.programme_id,
    programmeTitle: row.programme_title || null,
    salesId: row.sales_id,
    assignedRdvId: row.assigned_rdv_id,
    assignedRdvName: row.rdv_prenom || row.rdv_nom ? `${row.rdv_prenom || ""} ${row.rdv_nom || ""}`.trim() : null,
    assignedRdvEmail: row.rdv_email || null,
    assignedRdvPhone: row.rdv_phone || null,
    status: row.status,
    appliedAt: row.applied_at,
    studyDate: row.study_date ? String(row.study_date instanceof Date ? row.study_date.toISOString() : row.study_date).slice(0, 10) : null,
    applicationReference: row.application_reference,
    portalLogin: row.portal_login || null,
    portalPassword: row.portal_password_enc ? secretBox.decrypt(row.portal_password_enc) : null,
    portalUrl: row.portal_url || null,
    notes: row.notes,
    interviewDate: row.interview_date,
    interviewType: row.interview_type,
    interviewLink: row.interview_link,
    interviewInstructions: row.interview_instructions,
    decisionAt: row.decision_at,
    decisionReason: row.decision_reason,
    acceptanceReference: row.acceptance_reference,
    visaStatus: row.visa_status,
    visaSubmittedAt: row.visa_submitted_at,
    visaDecisionAt: row.visa_decision_at,
    visaDecisionReason: row.visa_decision_reason,
    visaPrepMeetingAt: row.visa_prep_meeting_at,
    visaPrepMeetingType: row.visa_prep_meeting_type,
    visaPrepMeetingLocation: row.visa_prep_meeting_location,
    visaPrepMeetingInstructions: row.visa_prep_meeting_instructions,
    visaEmbassyAppointmentAt: row.visa_embassy_appointment_at,
    staffMeetAt: row.staff_meet_at,
    staffMeetLink: row.staff_meet_link,
    staffMeetInstructions: row.staff_meet_instructions,
    visaDocsValidatedAt: row.visa_docs_validated_at,
    universityCelebratedAt: row.university_celebrated_at || null,
    visaCelebratedAt: row.visa_celebrated_at || null,
    translationDoneAt: row.translation_done_at || null,
    postponedKind: row.postponed_kind || null,
    postponedAt: row.postponed_at || null,
    retryOn: dateOnly(row.retry_on),
    retryIntake: row.retry_intake || "",
    postponedNote: row.postponed_note || "",
    retryOfId: row.retry_of_id || null,
    attemptNumber: row.attempt_number || 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function recordHistory(applicationId, studentId, oldStatus, newStatus, changedBy, comment) {
  await appRepo.addHistory({ applicationId, studentId, oldStatus, newStatus, changedBy, comment });
}

async function studentDisplayName(studentId) {
  const student = await userRepo.findById(studentId);
  return student ? `${student.prenom} ${student.nom}`.trim() : "Un étudiant";
}

// Appelée après chaque validation de document (studentDocumentService) et
// après l'ajout d'un vœu. Une candidature READY_TO_APPLY naît d'un vœu quand
// TOUS les documents obligatoires du pays (communs, déposés une seule fois)
// ET ceux propres à l'université sont VALIDATED ; le dossier global passe alors
// en phase UNIVERSITY_APPLICATION. N'écrase jamais une candidature existante.
// Un passeport, un CV, une photo… déposé et validé pour un pays vaut pour les
// autres pays visés quand le document porte le même nom. Les pièces au nom
// différent (traduction en italien, traduction en anglais) restent séparées.
async function shareValidatedDossierDocuments(studentId) {
  const profile = await studentRepo.findByUserId(studentId);
  const preferredCountries = profile?.preferred_countries || [];
  if (!preferredCountries.length) return;
  const requirements = (await studentDocRepo.findActiveRequirementsByCountryNames(preferredCountries)).filter((row) => !row.university_id);
  if (!requirements.length) return;
  const docs = await studentDocRepo.findStudentDocumentsByRequirementIds(studentId, requirements.map((row) => row.id));
  const byReq = new Map(docs.map((doc) => [doc.document_requirement_id, doc]));
  const groups = new Map();
  for (const requirement of requirements) {
    const list = groups.get(requirement.name) || [];
    list.push(requirement);
    groups.set(requirement.name, list);
  }
  for (const group of groups.values()) {
    const source = group.map((row) => byReq.get(row.id)).find((doc) => doc && doc.stored_filename && doc.status === "VALIDATED");
    if (!source) continue;
    const missing = group.filter((row) => {
      const doc = byReq.get(row.id);
      return !doc || !doc.stored_filename || doc.status === "PENDING";
    }).map((row) => row.id);
    if (!missing.length) continue;
    await studentDocRepo.upsertForRequirementIds(studentId, missing, {
      fileUrl: source.file_url,
      originalFilename: source.original_filename,
      storedFilename: source.stored_filename,
      mimeType: source.mime_type,
      fileSize: source.file_size
    });
    await studentDocRepo.updateStatusForRequirementIds(studentId, missing, "VALIDATED", source.reviewed_by, null);
  }
}

async function checkAndAdvanceReadyToApply(studentId) {
  const profile = await studentRepo.findByUserId(studentId);
  if (!profile) return;
  const preferredCountries = profile.preferred_countries || [];
  if (!preferredCountries.length) return;
  await shareValidatedDossierDocuments(studentId);

  await choiceService.ensureInitialChoice(studentId);
  const choices = await choiceRepo.listActiveForStudent(studentId);

  let anyReady = false;

  for (const countryName of preferredCountries) {
    const country = await countryRepo.findByNameCaseInsensitive(countryName);
    if (!country || !country.active) continue;

    const statuses = await studentDocRepo.findRequiredActiveStatusesForCountry(country.id, studentId);
    if (!statuses.length) continue; // aucun document obligatoire configuré : pas de vérité à constater
    const allValidated = statuses.every((s) => s.status === "VALIDATED");
    if (!allValidated) continue;

    anyReady = true;

    if (profile.assigned_sales_id) {
      await commissionService.awardCommission({
        userId: profile.assigned_sales_id,
        studentId,
        countryId: country.id,
        role: "SALES",
        stage: "DOCUMENTS_VALIDATED"
      });
    }

    // Nouveau parcours : aucun vœu pour ce pays → entretien d'orientation avec un RDV, qui choisira l'université.
    // (aussi quand toutes ses candidatures ont été refusées ou retirées, tant que le dossier n'est pas terminé)
    if (
      !choices.some((c) => c.country_id === country.id) &&
      !(await choiceRepo.hasLegacyChoice(studentId)) &&
      ["DOCUMENTS", "UNIVERSITY_APPLICATION"].includes(profile.dossier_stage || "DOCUMENTS") &&
      !(await appRepo.listForStudent(studentId)).some((a) => ["POSTPONED", "ACCEPTED"].includes(a.status))
    ) {
      await interviewService.requestInterview(studentId, country).catch((err) => {
        logger.error("Échec de la création de l'entretien d'orientation", { message: err.message });
      });
    }

    // Un vœu sans candidature devient « prêt à postuler » quand les documents
    // propres à son université sont aussi validés.
    for (const choice of choices.filter((c) => c.country_id === country.id && !c.application_id)) {
      const specific = await studentDocRepo.findRequiredActiveStatusesForUniversity(choice.university_id, studentId);
      if (!specific.every((s) => s.status === "VALIDATED")) continue;

      const alreadyTranslated = await appRepo.hasTranslatedApplication(studentId);
      const created = await appRepo.create({
        studentId,
        countryId: country.id,
        universityId: choice.university_id,
        salesId: profile.assigned_sales_id,
        choiceId: choice.id,
        fieldOfStudy: choice.field_of_study,
        translationPending: !alreadyTranslated
      });
      const label = `${choice.university_name}${choice.field_of_study ? `, ${choice.field_of_study}` : ""}`;
      if (alreadyTranslated) {
        await recordHistory(created.id, studentId, null, "READY_TO_APPLY", null, `Documents validés (déjà traduits) — dossier prêt à postuler (${label}).`);
        await autoAssignRdvForApply(created);
      } else {
        await recordHistory(created.id, studentId, null, "READY_TO_APPLY", null, `Documents validés — documents en traduction avant le dépôt (${label}).`);
        if (profile.assigned_sales_id) {
          await notificationService.notify(profile.assigned_sales_id, {
            type: "APPLICATION_UPDATE",
            title: "Documents à faire traduire",
            body: `${await studentDisplayName(studentId)} : tous les documents sont validés (${label}). Confirmez la fin de la traduction pour transmettre le dossier au Gestionnaire de dossiers.`,
            link: notificationService.focusLink(`/conseiller/etudiants/${studentId}`, "section:candidatures")
          });
        }
      }
    }
  }

  if (anyReady && profile.dossier_stage === "DOCUMENTS") {
    await studentRepo.setDossierStage(studentId, "UNIVERSITY_APPLICATION");
  }
}

async function listForStudent(auth, studentId) {
  const profile = await studentRepo.ensureProfile(studentId);
  if (!(await canViewStudent(auth, studentId, profile.assigned_sales_id))) {
    throw fail("Vous n’avez pas accès à ce dossier.", 403);
  }
  const rows = await appRepo.listForStudent(studentId);
  return rows.map(dto);
}

async function getHistoryForStudent(auth, studentId) {
  const profile = await studentRepo.ensureProfile(studentId);
  if (!(await canViewStudent(auth, studentId, profile.assigned_sales_id))) {
    throw fail("Vous n’avez pas accès à ce dossier.", 403);
  }
  return appRepo.listHistoryForStudent(studentId);
}

async function assertApplicationAccess(auth, application) {
  if (application.sales_id) {
    if (!canAccessApplication(auth, application.sales_id, application.assigned_rdv_id, application.student_id)) {
      throw fail("Vous n’avez pas accès à cette candidature.", 403);
    }
    return;
  }
  const profile = await studentRepo.ensureProfile(application.student_id);
  if (!canAccessStudent(auth, application.student_id, profile.assigned_sales_id)) {
    throw fail("Vous n’avez pas accès à cette candidature.", 403);
  }
}

function assertSalesOrAdmin(auth) {
  if (auth.role !== "SALES" && auth.role !== "ADMIN") {
    throw fail("Action réservée au conseiller ou à l’administrateur.", 403);
  }
}

// L'entretien terminé peut être déclaré par le Sales/Admin, ou par
// l'étudiant lui-même une fois l'entretien passé (dossier lui appartenant).
function assertRdvOrAdmin(auth, application) {
  const roles = authRoles(auth);
  if (roles.includes("ADMIN")) return;
  if (handlesApplication(auth, application, "RDV")) return;
  throw fail("Action réservée au Gestionnaire de dossiers assigné ou à l’administrateur.", 403);
}

function assertUniversityActor(auth, application) {
  const roles = authRoles(auth);
  if (roles.includes("ADMIN")) return;
  if (handlesApplication(auth, application, "RDV")) return;
  throw fail("Le dépôt et le suivi universitaire sont gérés par le Gestionnaire de dossiers assigné.", 403);
}

function assertSalesAdminOrOwnerStudent(auth, application) {
  const roles = authRoles(auth);
  if (roles.includes("ADMIN") || roles.includes("SALES")) return;
  if (handlesApplication(auth, application, "RDV")) return;
  if (auth.role === "STUDENT" && auth.sub === application.student_id) return;
  throw fail("Action non autorisée.", 403);
}

async function isActiveRdv(userId) {
  if (!userId) return false;
  const user = await userRepo.findById(userId);
  if (!user || user.is_active === false) return false;
  const roles = await userRoleRepo.getEffectiveRoles(user);
  return roles.includes("RDV");
}

async function pickRdv({ countryId, preferredUserId }) {
  if (preferredUserId && (await isActiveRdv(preferredUserId))) {
    const user = await userRepo.findById(preferredUserId);
    return { rdvUserId: preferredUserId, rdvName: `${user.prenom} ${user.nom}`.trim(), fallback: false, sameAsPart1: true };
  }
  const suggestion = await computeRdvSuggestion(countryId);
  return { ...suggestion, sameAsPart1: false };
}

async function applyRdvAssignment(application, pick, { visaPreparation, actorId, comment }) {
  const fields = { assigned_rdv_id: pick.rdvUserId };
  if (visaPreparation && !application.visa_status) fields.visa_status = "PREPARATION";
  const updated = await appRepo.update(application.id, fields);
  await recordHistory(
    application.id,
    application.student_id,
    application.status,
    application.status,
    actorId || null,
    comment
  );
  if (pick.rdvUserId) {
    await notificationService.notify(pick.rdvUserId, {
      type: "APPLICATION_ASSIGNED",
      title: visaPreparation ? "Dossier visa ouvert" : "Candidature universitaire à déposer",
      body: visaPreparation
        ? "La tranche visa est réglée : préparez le Meet et les documents visa avec l'étudiant (vous pouvez aussi ajouter et valider des documents)."
        : "Les documents d'études sont validés. Un Meet avec l'étudiant est optionnel, puis déposez la candidature.",
      link: visaPreparation ? notificationService.focusLink(`/rdv/etudiants/${application.student_id}`, "section:visa-documents") : notificationService.focusLink(`/rdv/etudiants/${application.student_id}`, "section:candidatures"),
      coverItem: application.student_id,
      coverScope: "RDV"
    });
  }
  return updated;
}

// Un étudiant a UN SEUL RDV pour toutes ses candidatures, même s'il vise plusieurs pays :
//  1. s'il a déjà un RDV sur une autre candidature en cours, c'est le même ;
//  2. sinon, le RDV spécialisé qui couvre le plus de ses pays visés (les pays de ses
//     vœux en cours et celui de cette candidature), le moins chargé en cas d'égalité ;
//  3. à défaut de spécialiste, le RDV actif le moins chargé.
async function pickRdvForStudent(application) {
  // Le RDV confirmé par le conseiller accompagne l'étudiant : il passe avant toute répartition automatique.
  const confirmedId = await interviewRepo.findConfirmedRdvId(application.student_id, application.country_id);
  if (confirmedId && (await isActiveRdv(confirmedId))) {
    const user = await userRepo.findById(confirmedId);
    return { rdvUserId: confirmedId, rdvName: `${user.prenom} ${user.nom}`.trim(), fallback: false, confirmed: true, covered: null };
  }

  const others = (await appRepo.listForStudent(application.student_id)).filter(
    (a) => a.id !== application.id && a.assigned_rdv_id && !["CLOSED", "REJECTED", "POSTPONED"].includes(a.status)
  );
  for (const other of others) {
    if (await isActiveRdv(other.assigned_rdv_id)) {
      const user = await userRepo.findById(other.assigned_rdv_id);
      return { rdvUserId: other.assigned_rdv_id, rdvName: `${user.prenom} ${user.nom}`.trim(), fallback: false, sameStudent: true, covered: null };
    }
  }

  const choices = await choiceRepo.listActiveForStudent(application.student_id);
  const countryIds = [...new Set([application.country_id, ...choices.map((c) => c.country_id)])];
  const specialists = await userRoleRepo.findRdvByCoverage(countryIds);
  if (specialists.length) {
    const best = specialists[0];
    return { rdvUserId: best.id, rdvName: `${best.prenom} ${best.nom}`.trim(), fallback: false, sameStudent: false, covered: best.covered, wanted: countryIds.length };
  }
  const suggestion = await computeRdvSuggestion(application.country_id);
  return { ...suggestion, sameStudent: false, covered: null };
}

async function autoAssignRdvForApply(application) {
  const pick = await pickRdvForStudent(application);
  if (!pick.rdvUserId) return application;
  const comment = pick.confirmed
    ? `Gestionnaire de dossiers attribué à ${pick.rdvName} (confirmé par le conseiller pour cet étudiant).`
    : pick.sameStudent
    ? `Gestionnaire de dossiers attribué à ${pick.rdvName} (déjà le Gestionnaire de dossiers de cet étudiant : un seul Gestionnaire de dossiers par étudiant).`
    : pick.fallback
      ? `Gestionnaire de dossiers attribué à ${pick.rdvName} (répartition équitable, aucun spécialiste pour ce pays).`
      : pick.covered && pick.wanted > 1
        ? `Gestionnaire de dossiers attribué à ${pick.rdvName} (spécialiste de ${pick.covered} des ${pick.wanted} pays visés par l'étudiant).`
        : `Gestionnaire de dossiers attribué à ${pick.rdvName} pour le dépôt de candidature.`;
  return applyRdvAssignment(application, pick, { visaPreparation: false, comment });
}

// Tranche visa réglée : le dossier visa s'ouvre chez le Gestionnaire de dossiers (le même qu'en partie 1,
// sinon le moins chargé). Le conseiller et lui ajoutent et valident les documents en parallèle ; le dépôt du
// visa reste bloqué tant que tous les documents obligatoires ne sont pas validés.
async function openVisaFile(applicationOrId) {
  const application = typeof applicationOrId === "string" ? await appRepo.findById(applicationOrId) : applicationOrId;
  if (!application || application.status !== "ACCEPTED" || application.visa_status) return null;
  if (!(await paymentService.isVisaGateOpen(application.student_id, application.country_id))) return null;
  const preferredUserId = application.assigned_rdv_id || (await interviewRepo.findConfirmedRdvId(application.student_id, application.country_id));
  const pick = await pickRdv({ countryId: application.country_id, preferredUserId });
  if (!pick.rdvUserId) {
    logger.error("Aucun Gestionnaire de dossiers actif pour ouvrir le dossier visa", { applicationId: application.id });
    return null;
  }
  const comment = pick.sameAsPart1
    ? `Tranche visa réglée : le dossier visa s'ouvre chez ${pick.rdvName} (même Gestionnaire de dossiers qu'en partie 1).`
    : `Tranche visa réglée : ${pick.rdvName} prend le dossier visa (Gestionnaire de dossiers de la partie 1 inactif, moins chargé).`;
  const updated = await applyRdvAssignment(application, pick, { visaPreparation: true, comment });
  await maybeAdvanceVisaAfterDocs(application.id);
  return updated;
}

// Tous les documents visa obligatoires sont validés : date de validation + commission du conseiller
// (toujours pour lui, même si c'est le Gestionnaire de dossiers qui valide le dernier document).
async function markVisaDocsValidated(application) {
  if (application.visa_docs_validated_at) return;
  await appRepo.update(application.id, { visa_docs_validated_at: new Date() });
  if (application.sales_id) {
    await commissionService.awardCommission({
      userId: application.sales_id,
      studentId: application.student_id,
      countryId: application.country_id,
      role: "SALES",
      stage: "VISA_DOCUMENTS_VALIDATED",
      applicationId: application.id
    });
  }
}

// Dossiers acceptés dont la tranche visa est réglée mais pas encore ouverts (ex. anciens dossiers).
async function openReadyVisaFiles() {
  const rows = await appRepo.listAcceptedWithoutVisa();
  for (const row of rows) await openVisaFile(row);
}

async function maybeAdvanceVisaAfterDocs(applicationId) {
  const application = await appRepo.findById(applicationId);
  if (!application || application.status !== "ACCEPTED") return;
  // Pas encore ouvert : s'il n'est plus bloqué par le paiement, il s'ouvre chez le Gestionnaire de dossiers.
  if (!application.visa_status) {
    await openVisaFile(application);
    return;
  }
  const requiredStatuses = await studentDocRepo.findRequiredActiveVisaStatusesForCountry(application.country_id, application.student_id);
  // Aucun document visa configuré pour ce pays : rien à valider automatiquement.
  if (!requiredStatuses.length) return;
  const allValid = requiredStatuses.every((r) => r.status === "VALIDATED");

  // Le dossier reste chez le Gestionnaire de dossiers. Un document obligatoire refusé
  // retire la validation et la commission impayée. Quand le conseiller a tout
  // revalidé, la validation et la commission reviennent, sans changer de responsable.
  if (application.visa_status !== "PREPARATION") return;
  if (!allValid) {
    if (application.visa_docs_validated_at) {
      await appRepo.update(application.id, { visa_docs_validated_at: null });
      await commissionService.voidUnpaidVisaDocumentsCommission(application);
    }
    return;
  }
  if (!application.visa_docs_validated_at) {
    await markVisaDocsValidated(application);
    if (application.assigned_rdv_id) {
      await notificationService.notify(application.assigned_rdv_id, {
        type: "VISA_DOCS_READY_AGAIN",
        title: "Documents visa validés",
        body: "Tous les documents visa obligatoires sont validés. Vous pouvez déposer le dossier visa.",
        link: notificationService.focusLink(`/rdv/etudiants/${application.student_id}`, "section:visa-documents"),
        coverItem: application.student_id,
        coverScope: "RDV"
      });
    }
  }
}

// §5 — Marquer comme candidature déposée. Confirme (ou modifie) l'université
// choisie par l'étudiant, renseigne la date/référence/commentaire.
function requireHttpsUrl(raw, label) {
  let parsed;
  try {
    parsed = new URL(String(raw || "").trim());
  } catch {
    throw fail(`${label} invalide.`, 400);
  }
  if (parsed.protocol !== "https:") throw fail(`${label} doit commencer par https://.`, 400);
  return parsed.toString();
}

function sanitizeUniversityName(raw) {
  return countryUniversityService.sanitizeName(raw);
}

async function resolveUniversity(countryId, payload) {
  const customName = payload.universityName ? sanitizeUniversityName(payload.universityName) : "";
  if (customName) {
    return universityRepo.findOrCreate({ countryId, name: customName, active: true });
  }
  if (payload.universityId) {
    const university = await universityRepo.findById(payload.universityId);
    if (!university || university.country_id !== countryId) {
      throw fail("Université invalide pour ce pays.", 400);
    }
    return university;
  }
  return null;
}

async function markApplied(auth, applicationId, payload) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  assertUniversityActor(auth, application);
  await assertApplicationAccess(auth, application);
  if (application.status !== "READY_TO_APPLY") {
    throw fail("Cette candidature n’est pas au statut « prête à postuler ».", 400);
  }
  if (!application.translation_done_at) {
    throw fail("Les documents sont encore en traduction : le conseiller doit confirmer la fin de la traduction avant le dépôt.", 409);
  }

  // Paiement : la tranche inscription doit être réglée avant le dépôt de la candidature.
  await paymentService.assertRegistrationPaid(application);

  // Une traduction demandée par le conseiller doit être déposée puis validée avant le dépôt de la candidature.
  const pendingTranslations = await translationRepo.pendingNames(application.student_id);
  if (pendingTranslations.length) {
    throw fail(`Traduction à valider avant le dépôt : ${pendingTranslations.join(", ")}.`, 409);
  }

  // Un document refusé (par le Gestionnaire de dossiers) doit être redéposé puis revalidé par le conseiller.
  const requiredStatuses = [
    ...(await studentDocRepo.findRequiredActiveStatusesForCountry(application.country_id, application.student_id)),
    ...(await studentDocRepo.findRequiredActiveStatusesForUniversity(application.university_id, application.student_id))
  ];
  if (requiredStatuses.some((d) => d.status === "REJECTED")) {
    throw fail("Un document est refusé : attendez que l'étudiant le redépose et que le conseiller le valide avant de déposer la candidature.", 409);
  }

  let universityId = application.university_id;
  const resolved = await resolveUniversity(application.country_id, payload);
  if (resolved) universityId = resolved.id;

  const appliedAt = payload.appliedAt ? new Date(payload.appliedAt) : new Date();
  if (Number.isNaN(appliedAt.getTime())) throw fail("Date de dépôt invalide.", 400);

  // Date d'étude du dossier par l'université (facultative) : rappel la veille.
  const studyRaw = String(payload.studyDate || "").slice(0, 10);
  let studyDate = null;
  if (studyRaw) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(studyRaw) || Number.isNaN(new Date(studyRaw).getTime())) throw fail("Date d'étude invalide.", 400);
    studyDate = studyRaw;
  }

  // Compte créé sur la plateforme de l'université : lien, identifiant (e-mail ou identifiant de la plateforme) et mot de passe obligatoires.
  const portalLogin = String(payload.portalLogin || "").trim();
  const portalPassword = String(payload.portalPassword || "");
  const portalUrl = String(payload.portalUrl || "").trim();
  if (!portalUrl) throw fail("Saisissez le lien de la plateforme de l'université.", 400);
  if (!portalLogin) throw fail("Saisissez l'identifiant du compte (e-mail ou identifiant de la plateforme).", 400);
  if (!portalPassword) throw fail("Saisissez le mot de passe du compte créé sur la plateforme de l'université.", 400);
  if (portalLogin.length > 200 || portalPassword.length > 200) throw fail("Identifiant ou mot de passe trop long.", 400);
  if (!/^https?:\/\/\S+$/i.test(portalUrl)) throw fail("Le lien de la plateforme doit commencer par http:// ou https://.", 400);

  const updated = await appRepo.update(applicationId, {
    portal_login: portalLogin,
    portal_password_enc: secretBox.encrypt(portalPassword),
    portal_url: portalUrl || null,
    university_id: universityId,
    programme_id: payload.programmeId || application.programme_id,
    status: "WAITING_UNIVERSITY_RESPONSE",
    applied_at: appliedAt,
    study_date: studyDate,
    study_reminded_for: null,
    application_reference: payload.applicationReference ? String(payload.applicationReference).trim() : null,
    notes: payload.notes ? String(payload.notes).trim() : null
  });

  await recordHistory(applicationId, application.student_id, application.status, "WAITING_UNIVERSITY_RESPONSE", auth.sub, "Candidature déposée.");
  await notifyStudent(application, `Votre candidature a été déposée. En attente de la réponse de l'université.`, auth.sub);
  await emailApplicationStep(updated, "APPLIED");

  if (application.assigned_rdv_id) {
    await commissionService.awardCommission({
      userId: application.assigned_rdv_id,
      studentId: application.student_id,
      countryId: application.country_id,
      role: "RDV",
      stage: "APPLIED",
      applicationId
    });
  }

  return dto({ ...updated, country_name: (await countryRepo.findById(updated.country_id))?.name });
}

// Le Gestionnaire de dossiers qui suit la candidature (ou l'admin) corrige le compte créé sur la plateforme
// de l'université après le dépôt : lien, identifiant, mot de passe (laissé vide = inchangé).
async function updatePortalAccount(auth, applicationId, payload) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  assertUniversityActor(auth, application);
  await assertApplicationAccess(auth, application);
  if (!application.applied_at && !application.portal_login) {
    throw fail("Le compte de la plateforme se renseigne au dépôt de la candidature.", 400);
  }

  const portalLogin = String(payload?.portalLogin || "").trim();
  const portalPassword = String(payload?.portalPassword || "");
  const portalUrl = String(payload?.portalUrl || "").trim();
  if (!portalUrl) throw fail("Saisissez le lien de la plateforme de l'université.", 400);
  if (!portalLogin) throw fail("Saisissez l'identifiant du compte (e-mail ou identifiant de la plateforme).", 400);
  if (!portalPassword && !application.portal_password_enc) throw fail("Saisissez le mot de passe du compte créé sur la plateforme de l'université.", 400);
  if (portalLogin.length > 200 || portalPassword.length > 200) throw fail("Identifiant ou mot de passe trop long.", 400);
  if (portalUrl.length > 500 || !/^https?:\/\/\S+$/i.test(portalUrl)) throw fail("Le lien de la plateforme doit commencer par http:// ou https://.", 400);

  const fields = { portal_login: portalLogin, portal_url: portalUrl };
  if (portalPassword) fields.portal_password_enc = secretBox.encrypt(portalPassword);
  const updated = await appRepo.update(applicationId, fields);

  const changes = [
    portalLogin !== (application.portal_login || "") ? "identifiant" : null,
    portalPassword ? "mot de passe" : null,
    portalUrl !== (application.portal_url || "") ? "lien" : null
  ].filter(Boolean);
  if (changes.length) {
    await recordHistory(applicationId, application.student_id, application.status, application.status, auth.sub, `Compte de la plateforme de l'université modifié (${changes.join(", ")}).`);
  }
  return dto({ ...updated, country_name: (await countryRepo.findById(updated.country_id))?.name, university_name: (await universityRepo.findById(updated.university_id))?.name });
}

// Correction interne d'une candidature déjà déposée : nom d'université et filière.
// Aucun e-mail, aucune notification, aucune commission, le statut ne change pas.
async function correctDepositedApplication(auth, applicationId, payload) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  assertUniversityActor(auth, application);
  await assertApplicationAccess(auth, application);
  if (!application.applied_at) {
    throw fail("Cette candidature n'est pas encore déposée.", 400);
  }

  const university = await resolveUniversity(application.country_id, { universityName: payload?.universityName });
  if (!university) throw fail("Saisissez le nom de l'université.", 400);
  const field = payload?.fieldOfStudy == null ? application.field_of_study || "" : String(payload.fieldOfStudy).trim().slice(0, 200);
  const previous = await universityRepo.findById(application.university_id);
  const updated = await appRepo.update(applicationId, {
    university_id: university.id,
    field_of_study: field
  });

  const bits = [];
  if (university.id !== application.university_id) bits.push(`université : ${previous?.name || "—"} → ${university.name}`);
  if (field !== (application.field_of_study || "")) bits.push(`filière : ${application.field_of_study || "—"} → ${field || "—"}`);
  if (bits.length) {
    await recordHistory(applicationId, application.student_id, application.status, application.status, auth.sub, `Correction silencieuse (${bits.join(" ; ")}).`);
  }
  return dto({
    ...updated,
    country_name: (await countryRepo.findById(updated.country_id))?.name,
    university_name: university.name
  });
}

// Retire une candidature déjà déposée, tant que l'université ne l'a pas acceptée.
// Le vœu disparaît de « Universités visées ». Aucun e-mail. Seule la commission
// « Candidature déposée » encore impayée du responsable est retirée.
async function removeDepositedApplication(auth, applicationId) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  const roles = authRoles(auth);
  if (!roles.includes("ADMIN") && !roles.includes("SALES") && !roles.includes("RDV")) {
    throw fail("Seuls l'administrateur, le conseiller et le Gestionnaire de dossiers peuvent supprimer une candidature.", 403);
  }
  // Gestionnaire de dossiers (sans rôle conseiller) : seulement une candidature qui lui est confiée.
  if (!roles.includes("ADMIN") && !roles.includes("SALES")) {
    if (!handlesApplication(auth, application, "RDV")) throw fail("Vous n’avez pas accès à cette candidature.", 403);
  } else {
    await assertApplicationAccess(auth, application);
  }
  if (!application.applied_at) {
    throw fail("Cette candidature n'est pas encore déposée.", 400);
  }
  if (application.status === "ACCEPTED" || application.visa_status) {
    throw fail("Une candidature acceptée, ou dont le visa a commencé, ne peut pas être supprimée.", 400);
  }
  const others = (await appRepo.listForStudent(application.student_id)).filter((row) => row.id !== application.id);
  await commissionService.voidUnpaidAppliedForStudent(application, others);
  if (application.choice_id) {
    await choiceRepo.withdraw(application.choice_id);
  } else {
    const choices = await choiceRepo.listActiveForStudent(application.student_id);
    const match = choices.find((row) => row.university_id === application.university_id && row.country_id === application.country_id);
    if (match) await choiceRepo.withdraw(match.id);
  }
  const removed = await appRepo.remove(applicationId);
  if (!removed) throw fail("Candidature introuvable.", 404);
  await refreshDossierStage(application.student_id);
  // Historique de la fiche : qui a retiré quelle candidature.
  const [country, university] = await Promise.all([countryRepo.findById(application.country_id), universityRepo.findById(application.university_id)]);
  await require("../repositories/profileChangeRepository").record(application.student_id, auth, roles.includes("ADMIN") ? "ADMIN" : roles.includes("SALES") ? "SALES" : "RDV", [
    { label: "Candidature supprimée", oldValue: `${university?.name || "Université"} · ${country?.name || ""}`, newValue: "" }
  ]);
  return { ok: true };
}

// Après suppression : l'étape du dossier suit ce qui reste. Le vœu n'est pas recréé.
async function refreshDossierStage(studentId) {
  const rows = await appRepo.listForStudent(studentId);
  if (rows.some((row) => row.visa_status === "ACCEPTED")) {
    await studentRepo.setDossierStage(studentId, "COMPLETED");
  } else if (rows.some((row) => row.status === "ACCEPTED")) {
    await studentRepo.setDossierStage(studentId, "VISA");
  } else {
    await studentRepo.setDossierStage(studentId, "UNIVERSITY_APPLICATION");
  }
}

// Décision de l'université pour UNE filière : l'étudiant (notification + e-mail),
// son conseiller et les admins sont prévenus dès que le RDV l'enregistre.
async function announceDecision(application, { accepted, reason }) {
  const [student, university, country, profile] = await Promise.all([
    userRepo.findById(application.student_id),
    universityRepo.findById(application.university_id),
    countryRepo.findById(application.country_id),
    studentRepo.findByUserId(application.student_id)
  ]);
  const who = student ? `${student.prenom} ${student.nom}` : "Un étudiant";
  const universityName = university?.name || "l'université";
  const fieldOfStudy = application.field_of_study || "";
  const target = fieldOfStudy ? `${universityName} (${fieldOfStudy})` : universityName;
  const verdict = accepted ? "accepté" : "refusé";

  await notificationService.notify(application.student_id, {
    type: accepted ? "APPLICATION_ACCEPTED" : "APPLICATION_REJECTED",
    title: accepted ? `Candidature acceptée : ${target}` : `Candidature refusée : ${target}`,
    body: accepted
      ? "Félicitations ! Préparez maintenant vos documents visa avec votre conseiller."
      : `${reason ? `Motif : ${reason}. ` : ""}Votre conseiller peut vous proposer une autre université.`,
    link: notificationService.focusLink("/espace", "section:progression")
  });

  const staffPayload = {
    type: accepted ? "APPLICATION_ACCEPTED" : "APPLICATION_REJECTED",
    title: `${who} ${verdict} : ${target}`,
    body: accepted
      ? `L'université a accepté l'étudiant${country?.name ? ` (${country.name})` : ""}. Validez les documents visa, puis le dossier reviendra au Gestionnaire de dossiers.`
      : `L'université a refusé la candidature${country?.name ? ` (${country.name})` : ""}.${reason ? ` Motif : ${reason}.` : ""}`
  };
  const salesId = application.sales_id || profile?.assigned_sales_id || null;
  if (accepted) {
    const salesPayload = {
      type: "APPLICATION_ACCEPTED",
      title: `${who} est accepté(e) : ${target}`,
      body: "À vous : faites régler la tranche visa si besoin, puis demandez les documents visa à l'étudiant et validez-les. Le Gestionnaire de dossiers prépare le visa avec lui en parallèle."
    };
    if (salesId) await notificationService.notify(salesId, { ...salesPayload, link: notificationService.focusLink(`/conseiller/etudiants/${application.student_id}`, "section:visa-documents") });
    if (application.assigned_rdv_id) {
      await notificationService.notify(application.assigned_rdv_id, {
        type: "APPLICATION_ACCEPTED",
        title: `${who} est accepté(e) : ${target}`,
        body: "Le conseiller valide d'abord les documents visa. Vous serez prévenu dès que le dossier visa vous revient pour le dépôt.",
        link: notificationService.focusLink(`/rdv/etudiants/${application.student_id}`, "section:candidatures"),
        coverItem: application.student_id,
        coverScope: "RDV"
      });
    }
    await notificationService.notifyAdmins({ ...staffPayload, link: `/conseiller/etudiants/${application.student_id}` });
  } else {
    if (salesId) await notificationService.notify(salesId, { ...staffPayload, link: `/conseiller/etudiants/${application.student_id}` });
    await notificationService.notifyAdmins({ ...staffPayload, link: `/conseiller/etudiants/${application.student_id}` });
  }

  try {
    if (student?.email) {
      const sent = await emailService.sendApplicationDecisionEmail(student.email, student.prenom, {
        accepted,
        universityName,
        fieldOfStudy,
        countryName: country?.name || "",
        reason
      });
      await keepMailCopy(student.id, sent);
    }
  } catch (err) {
    logger.error("Échec de l'envoi de l'email de décision", { message: err.message, stack: err.stack });
  }
}

// Copie dans l'espace « Mes e-mails » de l'étudiant.
async function keepMailCopy(studentId, sent) {
  await require("./studentMailService").record({ studentId, sentBy: null, subject: sent.subject, body: sent.text, attachments: [], messageId: sent.messageId });
}

// E-mail système à l'étudiant pour une étape clé (candidature déposée, visa accepté ou refusé),
// avec une copie dans son espace « Mes e-mails ». Ne fait jamais échouer l'action en cours.
async function emailApplicationStep(application, step, reason = null) {
  try {
    const [student, university, country] = await Promise.all([
      userRepo.findById(application.student_id),
      universityRepo.findById(application.university_id),
      countryRepo.findById(application.country_id)
    ]);
    if (!student?.email) return;
    const sent = await emailService.sendApplicationStepEmail(student.email, student.prenom, {
      step,
      universityName: university?.name || "l'université",
      fieldOfStudy: application.field_of_study || "",
      countryName: country?.name || "",
      reason
    });
    await keepMailCopy(student.id, sent);
  } catch (err) {
    logger.error("Échec de l'e-mail d'étape du dossier", { step, applicationId: application.id, message: err.message });
  }
}

// Notification à l'étudiant : la première phrase du texte sert de titre,
// la suite de détail.
async function notifyStudent(application, text) {
  const match = String(text).match(/^(.+?[.!?])\s+(.*)$/s);
  await notificationService.notify(application.student_id, {
    type: "APPLICATION_UPDATE",
    title: match ? match[1] : text,
    body: match ? match[2] : "",
    link: notificationService.focusLink("/espace", "section:progression")
  });
}

async function notifyAdminsOfVisaDecision(application, accepted, reason) {
  const student = await userRepo.findById(application.student_id);
  const country = await countryRepo.findById(application.country_id);
  const who = student ? `${student.prenom} ${student.nom}` : "Un étudiant";
  const visa = country?.name ? `Visa ${country.name}` : "Visa";
  await notificationService.notifyAdmins({
    type: accepted ? "VISA_ACCEPTED" : "VISA_REJECTED",
    title: accepted ? `Visa obtenu : ${who}` : `Visa refusé : ${who}`,
    body: accepted ? `${visa} accepté, dossier complet.` : `${visa} refusé. Motif : ${reason}`,
    link: notificationService.focusLink(`/conseiller/etudiants/${application.student_id}`, "section:candidatures")
  });
}

// §7 — Entretien demandé / planifié / modifié.
async function scheduleInterview(auth, applicationId, payload) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  assertUniversityActor(auth, application);
  await assertApplicationAccess(auth, application);
  if (!["WAITING_UNIVERSITY_RESPONSE", "INTERVIEW_REQUIRED", "INTERVIEW_SCHEDULED"].includes(application.status)) {
    throw fail("Cette candidature n’est pas dans un état permettant de planifier un entretien.", 400);
  }

  const date = payload.interviewDate ? new Date(payload.interviewDate) : null;
  if (!date || Number.isNaN(date.getTime())) throw fail("Date/heure d’entretien invalide.", 400);
  // Tous les entretiens se font en ligne.
  const type = "ONLINE";
  if (!payload.interviewLink) throw fail("Le lien de l’entretien en ligne est obligatoire.", 400);
  requireHttpsUrl(payload.interviewLink, "Le lien de l’entretien");

  const wasScheduled = application.status === "INTERVIEW_SCHEDULED";
  const updated = await appRepo.update(applicationId, {
    status: "INTERVIEW_SCHEDULED",
    interview_date: date,
    interview_type: type,
    interview_link: requireHttpsUrl(payload.interviewLink, "Le lien de l’entretien"),
    interview_instructions: payload.instructions ? String(payload.instructions).trim() : null
  });

  await recordHistory(
    applicationId,
    application.student_id,
    application.status,
    "INTERVIEW_SCHEDULED",
    auth.sub,
    wasScheduled ? "Entretien reprogrammé." : "Entretien planifié."
  );
  await notifyStudent(
    application,
    `Un entretien a été ${wasScheduled ? "reprogrammé" : "planifié"} le ${date.toLocaleString("fr-FR")}.`,
    auth.sub
  );

  // Étape importante : l'étudiant doit être prévenu par email en plus du
  // message dans l'application (ne bloque jamais la planification si
  // l'envoi échoue).
  try {
    const student = await userRepo.findById(application.student_id);
    const country = await countryRepo.findById(application.country_id);
    const university = await universityRepo.findById(updated.university_id);
    if (student?.email) {
      await emailService.sendInterviewEmail(student.email, student.prenom, {
        universityName: university?.name || "votre université",
        countryName: country?.name || "",
        dateLabel: date.toLocaleString("fr-FR", { weekday: "long", day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }),
        type,
        link: type === "ONLINE" ? String(payload.interviewLink).trim() : null,
        instructions: payload.instructions ? String(payload.instructions).trim() : null
      });
    }
  } catch (err) {
    logger.error("Échec de l'envoi de l'email d'entretien", { message: err.message, stack: err.stack });
  }

  return dto({ ...updated, country_name: (await countryRepo.findById(updated.country_id))?.name });
}

// §8 — Entretien terminé.
async function completeInterview(auth, applicationId) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  assertSalesAdminOrOwnerStudent(auth, application);
  if (auth.role !== "STUDENT") await assertApplicationAccess(auth, application);
  if (application.status !== "INTERVIEW_SCHEDULED") {
    throw fail("Aucun entretien planifié pour cette candidature.", 400);
  }

  const updated = await appRepo.update(applicationId, { status: "WAITING_UNIVERSITY_RESPONSE" });
  await recordHistory(applicationId, application.student_id, application.status, "WAITING_UNIVERSITY_RESPONSE", auth.sub, "Entretien réalisé — en attente de la décision de l’université.");
  return dto({ ...updated, country_name: (await countryRepo.findById(updated.country_id))?.name });
}

// §9 — Acceptation.
async function markAccepted(auth, applicationId, payload) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  assertUniversityActor(auth, application);
  await assertApplicationAccess(auth, application);
  if (!["WAITING_UNIVERSITY_RESPONSE", "INTERVIEW_SCHEDULED", "INTERVIEW_COMPLETED"].includes(application.status)) {
    throw fail("Cette candidature n’est pas dans un état permettant une acceptation.", 400);
  }

  const updated = await appRepo.update(applicationId, {
    payment_contacted_at: null,
    payment_followup_on: null,
    payment_followup_notified_at: null,
    status: "ACCEPTED",
    decision_at: new Date(),
    acceptance_reference: payload.reference ? String(payload.reference).trim() : null,
    notes: payload.comment ? String(payload.comment).trim() : application.notes
  });
  await recordHistory(applicationId, application.student_id, application.status, "ACCEPTED", auth.sub, payload.comment || "Étudiant accepté par l’université.");
  await announceDecision(application, { accepted: true });
  // Tranche visa non réglée : l'étudiant est prévenu (notification + e-mail), le dossier visa reste fermé.
  await paymentService.requestVisaPayment(updated);

  await studentRepo.setDossierStage(application.student_id, "VISA");

  if (application.assigned_rdv_id) {
    await commissionService.awardCommission({
      userId: application.assigned_rdv_id,
      studentId: application.student_id,
      countryId: application.country_id,
      role: "RDV",
      stage: "ACCEPTED",
      applicationId
    });
  }

  await maybeAdvanceVisaAfterDocs(applicationId);

  return dto({ ...updated, country_name: (await countryRepo.findById(updated.country_id))?.name });
}

// §11 — Refus, motif obligatoire.
async function markRejected(auth, applicationId, reason) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  assertUniversityActor(auth, application);
  await assertApplicationAccess(auth, application);
  const trimmed = String(reason || "").trim();
  if (!trimmed) throw fail("Un motif est obligatoire pour refuser une candidature.", 400);
  if (["ACCEPTED", "REJECTED", "CLOSED"].includes(application.status)) {
    throw fail("Cette candidature est déjà clôturée.", 400);
  }

  const updated = await appRepo.update(applicationId, {
    status: "REJECTED",
    decision_at: new Date(),
    decision_reason: trimmed
  });
  await recordHistory(applicationId, application.student_id, application.status, "REJECTED", auth.sub, trimmed);
  await announceDecision(application, { accepted: false, reason: trimmed });
  return dto({ ...updated, country_name: (await countryRepo.findById(updated.country_id))?.name });
}

// §12 — Clôturer le parcours (après refus), ne réouvre rien.
async function closeApplication(auth, applicationId, comment) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  assertUniversityActor(auth, application);
  await assertApplicationAccess(auth, application);
  if (application.status !== "REJECTED") {
    throw fail("Seule une candidature refusée peut être clôturée.", 400);
  }
  const updated = await appRepo.update(applicationId, { status: "CLOSED" });
  await recordHistory(applicationId, application.student_id, application.status, "CLOSED", auth.sub, comment || "Parcours universitaire clôturé.");
  return dto({ ...updated, country_name: (await countryRepo.findById(updated.country_id))?.name });
}

// §12 — Postuler dans une autre université après refus : NE modifie PAS
// l'ancienne candidature (conservée telle quelle), en crée une nouvelle.
async function reapply(auth, applicationId, payload) {
  const previous = await appRepo.findById(applicationId);
  if (!previous) throw fail("Candidature introuvable.", 404);
  assertUniversityActor(auth, previous);
  await assertApplicationAccess(auth, previous);
  const visaRejected = previous.visa_status === "REJECTED";
  const postponedApplication = previous.status === "POSTPONED" && previous.postponed_kind === "APPLICATION";
  if (previous.status !== "REJECTED" && !visaRejected && !postponedApplication) {
    throw fail("Une nouvelle candidature ne peut être créée qu’après un refus.", 400);
  }
  const university = await resolveUniversity(previous.country_id, payload);
  if (!university) throw fail("Choisissez ou saisissez une université.", 400);

  // L'ancien vœu (refusé) est clos ; la nouvelle université devient un nouveau vœu.
  const fieldOfStudy = String(payload.fieldOfStudy || previous.field_of_study || "").trim();
  if (previous.choice_id) await choiceRepo.withdraw(previous.choice_id);
  let choice = null;
  try {
    choice = await choiceRepo.create({
      studentId: previous.student_id,
      countryId: previous.country_id,
      universityId: university.id,
      fieldOfStudy,
      addedBy: auth.sub,
      addedByRole: authRoles(auth).includes("ADMIN") ? "ADMIN" : "RDV"
    });
  } catch (error) {
    if (error.code !== "23505") throw error;
  }
  const created = await appRepo.create({
    studentId: previous.student_id,
    countryId: previous.country_id,
    universityId: university.id,
    programmeId: payload.programmeId || null,
    salesId: previous.sales_id,
    choiceId: choice ? choice.id : null,
    fieldOfStudy
  });
  await recordHistory(
    created.id,
    previous.student_id,
    null,
    "READY_TO_APPLY",
    auth.sub,
    visaRejected ? `Nouvelle candidature après refus du visa (${university.name}).` : `Nouvelle candidature après refus (${university.name}).`
  );
  await autoAssignRdvForApply(created);
  if (visaRejected) {
    await studentRepo.setDossierStage(previous.student_id, "UNIVERSITY_APPLICATION");
  }
  return dto({ ...created, country_name: (await countryRepo.findById(created.country_id))?.name, university_name: university.name });
}

// §10/§16 — Transfert au Gestionnaire de dossiers. Le Sales reste associé au
// dossier (jamais retiré) ; le RDV devient responsable des étapes visa.
// Calcule quel RDV recevrait le dossier si on lance le transfert automatique
// maintenant : RDV spécialisé sur ce pays le moins chargé, ou à défaut (aucun
// RDV configuré pour ce pays) le RDV actif le moins chargé toutes destinations
// confondues, pour une répartition équitable. Utilisé pour la confirmation
// affichée au Sales avant transfert, et par assignRdv lui-même.
async function computeRdvSuggestion(countryId) {
  const specialized = await userRoleRepo.findRdvForCountry(countryId);
  if (specialized.length) {
    const pick = specialized[0];
    return { rdvUserId: pick.id, rdvName: `${pick.prenom} ${pick.nom}`.trim(), fallback: false };
  }
  const anyRdv = await userRoleRepo.findLeastLoadedActiveRdv();
  if (!anyRdv.length) return { rdvUserId: null, rdvName: null, fallback: true };
  const pick = anyRdv[0];
  return { rdvUserId: pick.id, rdvName: `${pick.prenom} ${pick.nom}`.trim(), fallback: true };
}

async function suggestRdv(auth, applicationId) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  await assertApplicationAccess(auth, application);
  return computeRdvSuggestion(application.country_id);
}

async function assignRdv(auth, applicationId, payload) {
  const roles = authRoles(auth);
  if (!roles.includes("ADMIN")) {
    throw fail("La réattribution manuelle d'un Gestionnaire de dossiers est réservée à l'administrateur.", 403);
  }
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);

  let rdvUserId = payload.rdvUserId || null;
  let fallback = false;
  if (!rdvUserId) {
    const suggestion = await computeRdvSuggestion(application.country_id);
    if (!suggestion.rdvUserId) {
      throw fail("Aucun Gestionnaire de dossiers actif n'existe. Créez-en un ou choisissez-en un manuellement.", 409);
    }
    rdvUserId = suggestion.rdvUserId;
    fallback = suggestion.fallback;
  } else if (!(await isActiveRdv(rdvUserId))) {
    throw fail("Ce compte n'est pas un Gestionnaire de dossiers actif.", 400);
  }

  const wasAlreadyAssigned = Boolean(application.assigned_rdv_id);
  const fields = { assigned_rdv_id: rdvUserId };
  if (application.status === "ACCEPTED" && application.visa_docs_validated_at && !application.visa_status) {
    fields.visa_status = "PREPARATION";
  }
  const updated = await appRepo.update(applicationId, fields);
  await interviewRepo.followRdvChange(application.student_id, application.country_id, rdvUserId, auth.sub);
  const rdvUser = await userRepo.findById(rdvUserId);
  const rdvName = rdvUser ? `${rdvUser.prenom} ${rdvUser.nom}`.trim() : "Gestionnaire de dossiers";
  const comment = wasAlreadyAssigned
    ? `Dossier réattribué à ${rdvName}.`
    : fallback
      ? `Dossier transféré à ${rdvName} — attribution équitable parmi tous les Gestionnaires de dossiers actifs.`
      : `Dossier transféré à ${rdvName}.`;
  await recordHistory(applicationId, application.student_id, application.status, application.status, auth.sub, comment);
  // Les dossiers clôturés de l'étudiant suivent le nouveau Gestionnaire, pour que
  // l'étudiant ne reste pas affiché chez l'ancien. Les commissions déjà gagnées
  // restent à l'ancien (elles sont enregistrées à son nom dans commission_earnings).
  if (application.assigned_rdv_id && application.assigned_rdv_id !== rdvUserId && application.status !== "CLOSED") {
    const moved = await appRepo.moveClosedForStudent(application.student_id, application.assigned_rdv_id, rdvUserId);
    for (const row of moved) {
      await recordHistory(row.id, application.student_id, row.status, row.status, auth.sub, `Dossier clôturé réattribué à ${rdvName} (suit l'étudiant).`);
    }
  }
  return dto({ ...updated, country_name: (await countryRepo.findById(updated.country_id))?.name, university_name: (await universityRepo.findById(updated.university_id))?.name });
}

// Le conseiller confirme que les documents d'études sont traduits : la candidature
// passe « À déposer » chez le Gestionnaire de dossiers (attribué à ce moment-là).
async function markTranslationDone(auth, applicationId) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  const roles = authRoles(auth);
  if (!roles.includes("ADMIN") && !handlesApplication(auth, application, "SALES")) {
    throw fail("Seul le conseiller de l'étudiant ou un administrateur peut confirmer la traduction.", 403);
  }
  if (application.status !== "READY_TO_APPLY" || application.translation_done_at) {
    throw fail("Cette candidature n'est pas en attente de traduction.", 400);
  }

  let updated = await appRepo.update(applicationId, { translation_done_at: new Date(), translation_done_by: auth.sub });
  await recordHistory(applicationId, application.student_id, application.status, application.status, auth.sub, "Traduction des documents terminée — dossier transmis au Gestionnaire de dossiers pour le dépôt.");
  if (!updated.assigned_rdv_id) updated = await autoAssignRdvForApply(updated);
  await notifyStudent(updated, "Vos documents sont traduits. Votre Gestionnaire de dossiers va maintenant déposer votre candidature.");
  return dto({ ...updated, country_name: (await countryRepo.findById(updated.country_id))?.name, university_name: (await universityRepo.findById(updated.university_id))?.name });
}

async function scheduleStaffMeet(auth, applicationId, payload) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  assertUniversityActor(auth, application);
  if (application.status !== "READY_TO_APPLY") {
    throw fail("Le Meet optionnel se planifie avant le dépôt de candidature.", 400);
  }
  const date = payload.date ? new Date(payload.date) : null;
  if (!date || Number.isNaN(date.getTime())) throw fail("Date/heure du Meet invalide.", 400);
  const link = requireHttpsUrl(payload.link, "Le lien du Meet");
  const instructions = payload.instructions ? String(payload.instructions).trim() : null;
  const updated = await appRepo.update(applicationId, {
    staff_meet_at: date,
    staff_meet_link: link,
    staff_meet_instructions: instructions
  });
  await recordHistory(
    applicationId,
    application.student_id,
    application.status,
    application.status,
    auth.sub,
    `Meet optionnel ${application.staff_meet_at ? "reprogrammé" : "planifié"} le ${date.toLocaleString("fr-FR")}.`
  );
  await notifyStudent(
    updated,
    `Un rendez-vous Meet a été ${application.staff_meet_at ? "reprogrammé" : "planifié"} le ${date.toLocaleString("fr-FR")}. Il n'est pas obligatoire pour déposer la candidature.`,
    auth.sub
  );
  return dto({ ...updated, country_name: (await countryRepo.findById(updated.country_id))?.name, university_name: (await universityRepo.findById(updated.university_id))?.name });
}

// Crée automatiquement un lien Google Meet (événement Google Calendar) pour
// l'un des trois rendez-vous en ligne. Mêmes droits et mêmes états que la
// planification correspondante : on ne crée pas un événement (et une
// invitation envoyée à l'étudiant) pour une action qui serait refusée ensuite.
const MEET_KINDS = {
  interview: { title: "Entretien universitaire", guard: assertUniversityActor },
  staff: { title: "Rendez-vous SM Edu Travel", guard: assertUniversityActor },
  visaPrep: { title: "Préparation à l'entretien visa", guard: assertRdvOrAdmin }
};
const recentMeetRequests = new Map();

async function createMeetLink(auth, applicationId, payload) {
  const kind = MEET_KINDS[payload?.kind];
  if (!kind) throw fail("Type de rendez-vous inconnu.", 400);
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  kind.guard(auth, application);

  if (payload.kind === "interview" && !["WAITING_UNIVERSITY_RESPONSE", "INTERVIEW_REQUIRED", "INTERVIEW_SCHEDULED"].includes(application.status)) {
    throw fail("Cette candidature n’est pas dans un état permettant de planifier un entretien.", 400);
  }
  if (payload.kind === "staff" && application.status !== "READY_TO_APPLY") {
    throw fail("Le Meet optionnel se planifie avant le dépôt de candidature.", 400);
  }
  if (payload.kind === "visaPrep") {
    assertVisaSchedulable(application);
    await paymentService.assertVisaGateOpen(application.student_id, application.country_id);
  }

  const date = payload.date ? new Date(payload.date) : null;
  if (!date || Number.isNaN(date.getTime())) throw fail("Choisissez d'abord la date et l'heure du rendez-vous.", 400);

  // Anti double-clic : chaque création envoie une invitation à l'étudiant.
  const key = `${applicationId}:${payload.kind}`;
  if (Date.now() - (recentMeetRequests.get(key) || 0) < 15_000) {
    throw fail("Un lien vient d'être créé pour ce rendez-vous. Patientez quelques secondes.", 429);
  }
  recentMeetRequests.set(key, Date.now());

  const student = await userRepo.findById(application.student_id);
  const actor = await userRepo.findById(auth.sub);
  const university = application.university_id ? await universityRepo.findById(application.university_id) : null;
  const studentName = student ? `${student.prenom} ${student.nom}`.trim() : "étudiant";
  const title = `${kind.title} — ${studentName}${university?.name ? ` (${university.name})` : ""}`;

  try {
    const meet = await googleCalendar.createMeetEvent({
      title,
      description: `Rendez-vous organisé via SM Edu Travel pour ${studentName}.`,
      startAt: date,
      durationMinutes: payload.durationMinutes,
      attendees: [student?.email, actor?.email]
    });
    await recordHistory(
      applicationId,
      application.student_id,
      application.status,
      application.status,
      auth.sub,
      `Lien Google Meet créé automatiquement (${kind.title.toLowerCase()}).`
    );
    return { link: meet.link, calendarLink: meet.htmlLink };
  } catch (error) {
    // L'échec ne doit pas bloquer 15 s de plus la nouvelle tentative.
    recentMeetRequests.delete(key);
    throw error;
  }
}

// Étape visa 1/3 — le dossier visa est déposé.
async function markVisaSubmitted(auth, applicationId) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  assertRdvOrAdmin(auth, application);
  if (application.visa_status !== "PREPARATION") {
    throw fail("Le dossier visa n’est pas en préparation.", 400);
  }

  if (!application.visa_docs_validated_at) {
    throw fail("Le conseiller doit d'abord valider les documents visa de l'étudiant.", 400);
  }
  const requiredStatuses = await studentDocRepo.findRequiredActiveVisaStatusesForCountry(application.country_id, application.student_id);
  const notValidated = requiredStatuses.filter((r) => r.status !== "VALIDATED");
  if (notValidated.length) {
    throw fail("Tous les documents visa obligatoires doivent être validés avant de déposer le dossier.", 400);
  }
  // Paiement : la tranche visa doit être réglée avant le dépôt.
  await paymentService.assertVisaPaid(application);

  const updated = await appRepo.update(applicationId, { visa_status: "SUBMITTED", visa_submitted_at: new Date() });
  await recordHistory(applicationId, application.student_id, "VISA_PREPARATION", "VISA_SUBMITTED", auth.sub, "Dossier visa déposé.");
  await notifyStudent(updated, "Votre dossier visa a été déposé. En attente de la décision.", auth.sub);
  await emailApplicationStep(updated, "VISA_SUBMITTED");

  return dto({ ...updated, country_name: (await countryRepo.findById(updated.country_id))?.name, university_name: (await universityRepo.findById(updated.university_id))?.name });
}

// Étape visa 2/3 (issue positive) — visa accepté, dossier complet.
async function markVisaAccepted(auth, applicationId, payload) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  assertRdvOrAdmin(auth, application);
  if (application.visa_status !== "SUBMITTED") {
    throw fail("Le dossier visa doit être déposé avant de pouvoir être accepté.", 400);
  }

  const comment = payload?.comment ? String(payload.comment).trim() : null;
  const updated = await appRepo.update(applicationId, {
    visa_status: "ACCEPTED",
    visa_decision_at: new Date(),
    visa_decision_reason: comment
  });
  await recordHistory(applicationId, application.student_id, "VISA_SUBMITTED", "VISA_ACCEPTED", auth.sub, comment || "Visa accepté.");
  await notifyStudent(updated, "Félicitations, votre visa a été accepté ! Votre dossier est désormais complet.", auth.sub);
  await notifyAdminsOfVisaDecision(application, true);
  await emailApplicationStep(updated, "VISA_ACCEPTED");
  await studentRepo.setDossierStage(application.student_id, "COMPLETED");

  if (application.assigned_rdv_id) {
    await commissionService.awardCommission({
      userId: application.assigned_rdv_id,
      studentId: application.student_id,
      countryId: application.country_id,
      role: "RDV",
      stage: "VISA_ACCEPTED",
      applicationId
    });
  }

  return dto({ ...updated, country_name: (await countryRepo.findById(updated.country_id))?.name, university_name: (await universityRepo.findById(updated.university_id))?.name });
}

// ── Relance du conseiller : l'étudiant accepté n'a pas réglé la tranche visa ──
const PAYMENT_RECALL_DAYS = 4;

async function assertSalesOfApplication(auth, applicationId) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  if (authRoles(auth).includes("ADMIN") || handlesApplication(auth, application, "SALES")) return application;
  // Anciennes candidatures sans conseiller propre : le conseiller de l'étudiant (ou son remplaçant) fait foi,
  // comme dans son tableau de bord qui les lui affiche.
  const profile = await studentRepo.ensureProfile(application.student_id);
  if (canAccessStudent(auth, application.student_id, profile.assigned_sales_id)) return application;
  throw fail("Action réservée au conseiller du dossier.", 403);
}

// La relance concerne l'étudiant, pas une seule candidature : on marque toutes ses candidatures qui attendent
// un paiement, sinon la ligne réapparaît aussitôt avec la candidature suivante.
async function markChased(application, fields) {
  const apps = await appRepo.listForStudent(application.student_id);
  const ids = new Set([application.id]);
  for (const a of apps) {
    if (a.status === "READY_TO_APPLY" || (a.status === "ACCEPTED" && !a.visa_status)) ids.add(a.id);
  }
  for (const id of ids) await appRepo.update(id, fields);
}

// Le conseiller a contacté l'étudiant (WhatsApp) : l'action disparaît de sa liste, elle reviendra dans 4 jours.
async function markPaymentContacted(auth, applicationId) {
  const application = await assertSalesOfApplication(auth, applicationId);
  await markChased(application, { payment_contacted_at: new Date(), payment_followup_on: null, payment_followup_notified_at: null });
  return { ok: true };
}

// Date choisie par le conseiller : l'action revient dans sa liste ce jour-là si l'étudiant n'a toujours pas payé.
async function setPaymentFollowup(auth, applicationId, date) {
  const application = await assertSalesOfApplication(auth, applicationId);
  const day = String(date || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw fail("Date de relance invalide.", 400);
  if (day < new Date().toISOString().slice(0, 10)) throw fail("La date de relance ne peut pas être dans le passé.", 400);
  await markChased(application, { payment_contacted_at: new Date(), payment_followup_on: day, payment_followup_notified_at: null });
  return { ok: true };
}

// Une fois par jour : le conseiller est prévenu quand sa relance arrive à échéance (4 jours après le dernier
// contact, ou à la date qu'il a choisie) et que l'étudiant n'a toujours rien payé.
async function sendPaymentFollowups() {
  const rows = await appRepo.listPaymentFollowupsDue(PAYMENT_RECALL_DAYS);
  const onHold = await require("../repositories/studentHoldRepository").activeStudentIds(rows.map((r) => r.student_id));
  for (const row of rows) {
    if (onHold.has(row.student_id)) continue; // dossier « En attente » : pas de relance pendant la pause
    const registrationPhase = row.status === "READY_TO_APPLY";
    if (registrationPhase ? !(await paymentService.registrationPaymentDue(row.student_id, row.country_id)) : await paymentService.isVisaGateOpen(row.student_id, row.country_id)) continue;
    if (!row.sales_id) continue;
    await notificationService.notify(row.sales_id, {
      type: "VISA_PAYMENT_FOLLOWUP",
      title: `Toujours impayé : contactez ${row.student_prenom} ${row.student_nom}`,
      body: registrationPhase
        ? `${row.student_prenom} ${row.student_nom} n'a pas réglé la tranche 1 : sa candidature ne peut pas être déposée. Recontactez-le/la, ou fixez une date de relance.`
        : `${row.student_prenom} ${row.student_nom} est accepté(e) mais n'a pas réglé la tranche visa. Recontactez-le/la, ou fixez une date de relance.`,
      link: notificationService.focusLink(`/conseiller/etudiants/${row.student_id}`, "section:paiements")
    });
    await appRepo.update(row.id, { payment_followup_notified_at: new Date() });
  }
}

// Étape visa 2/3 (issue négative) — refus, motif obligatoire, état final :
// le dossier est clôturé (status CLOSED). Un nouvel essai passe par reapply()
// (nouvelle candidature, historique de celle-ci conservé intact).
async function markVisaRejected(auth, applicationId, reason) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  assertRdvOrAdmin(auth, application);
  const trimmed = String(reason || "").trim();
  if (!trimmed) throw fail("Un motif est obligatoire pour refuser un visa.", 400);
  if (application.visa_status !== "SUBMITTED") {
    throw fail("Le dossier visa doit être déposé avant une décision.", 400);
  }

  const updated = await appRepo.update(applicationId, {
    visa_status: "REJECTED",
    visa_decision_at: new Date(),
    visa_decision_reason: trimmed,
    status: "CLOSED"
  });
  await recordHistory(applicationId, application.student_id, "VISA_SUBMITTED", "VISA_REJECTED", auth.sub, trimmed);
  await notifyStudent(updated, `Votre visa a été refusé. Motif : ${trimmed}. Une nouvelle candidature peut être ouverte si vous le souhaitez.`, auth.sub);
  await notifyAdminsOfVisaDecision(application, false, trimmed);
  await emailApplicationStep(updated, "VISA_REJECTED", trimmed);
  return dto({ ...updated, country_name: (await countryRepo.findById(updated.country_id))?.name, university_name: (await universityRepo.findById(updated.university_id))?.name });
}

// Les créneaux d'ambassade se réservent souvent des semaines à l'avance : le Gestionnaire de dossiers
// (ou l'admin, jamais le conseiller) peut planifier réunion et rendez-vous dès que l'université a
// accepté l'étudiant, même si les documents visa ne sont pas encore déposés ni validés.
function assertVisaSchedulable(application) {
  if (application.status !== "ACCEPTED") {
    throw fail("Un rendez-vous visa se planifie une fois l'étudiant accepté par l'université.", 400);
  }
  if (application.visa_status === "ACCEPTED" || application.visa_status === "REJECTED") {
    throw fail("La décision du visa est déjà rendue pour ce dossier.", 400);
  }
}

// §Visa — le RDV planifie une réunion de préparation à l'entretien visa
// (en ligne ou en présentiel). Peut être reprogrammée librement.
async function scheduleVisaPrepMeeting(auth, applicationId, payload) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  assertRdvOrAdmin(auth, application);
  assertVisaSchedulable(application);
  await paymentService.assertVisaGateOpen(application.student_id, application.country_id);

  const date = payload.date ? new Date(payload.date) : null;
  if (!date || Number.isNaN(date.getTime())) throw fail("Date/heure de réunion invalide.", 400);
  const type = payload.type === "IN_PERSON" ? "IN_PERSON" : "ONLINE";
  const location = String(payload.location || "").trim();
  if (!location) throw fail(type === "ONLINE" ? "Le lien de la réunion (Meet) est obligatoire." : "L'adresse de la réunion est obligatoire.", 400);
  const instructions = payload.instructions ? String(payload.instructions).trim() : null;

  const wasScheduled = Boolean(application.visa_prep_meeting_at);
  const updated = await appRepo.update(applicationId, {
    visa_prep_meeting_at: date,
    visa_prep_meeting_type: type,
    visa_prep_meeting_location: location,
    visa_prep_meeting_instructions: instructions
  });

  // Avant la transmission au visa, l'étape visa est vide : l'historique garde le statut de la candidature.
  await recordHistory(
    applicationId,
    application.student_id,
    application.visa_status || application.status,
    application.visa_status || application.status,
    auth.sub,
    `Réunion de préparation à l'entretien visa ${wasScheduled ? "reprogrammée" : "planifiée"} le ${date.toLocaleString("fr-FR")}.`
  );
  await notifyStudent(
    updated,
    `Une réunion de préparation à votre entretien visa a été ${wasScheduled ? "reprogrammée" : "planifiée"} le ${date.toLocaleString("fr-FR")}.`,
    auth.sub
  );

  try {
    const student = await userRepo.findById(application.student_id);
    if (student?.email) {
      const sent = await emailService.sendVisaPrepMeetingEmail(student.email, student.prenom, {
        dateLabel: date.toLocaleString("fr-FR", { weekday: "long", day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }),
        type,
        location,
        instructions
      });
      await keepMailCopy(student.id, sent);
    }
  } catch (err) {
    logger.error("Échec de l'envoi de l'email de réunion de préparation visa", { message: err.message, stack: err.stack });
  }

  return dto({ ...updated, country_name: (await countryRepo.findById(updated.country_id))?.name, university_name: (await universityRepo.findById(updated.university_id))?.name });
}

// Dès l'acceptation : le Gestionnaire de dossiers lance un Meet tout de suite
// pour expliquer les documents visa. Le lien est enregistré comme réunion
// de préparation, l'étudiant est invité, et le dépôt des documents s'ouvre.
async function launchVisaExplainMeet(auth, applicationId) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  assertRdvOrAdmin(auth, application);
  assertVisaSchedulable(application);
  await paymentService.assertVisaGateOpen(application.student_id, application.country_id);

  const key = `${applicationId}:visaExplain`;
  if (Date.now() - (recentMeetRequests.get(key) || 0) < 15_000) {
    throw fail("Un Meet vient d'être lancé pour ce dossier. Patientez quelques secondes.", 429);
  }
  recentMeetRequests.set(key, Date.now());

  const [student, actor, university, requirements] = await Promise.all([
    userRepo.findById(application.student_id),
    userRepo.findById(auth.sub),
    application.university_id ? universityRepo.findById(application.university_id) : Promise.resolve(null),
    studentDocRepo.findActiveVisaRequirementsByCountryId(application.country_id)
  ]);
  const names = requirements.filter((row) => row.required).map((row) => row.name);
  const studentName = student ? `${student.prenom} ${student.nom}`.trim() : "étudiant";
  const title = `Documents visa — ${studentName}${university?.name ? ` (${university.name})` : ""}`;
  const description = names.length
    ? `Réunion pour expliquer les documents nécessaires au visa.\n\n${names.map((name) => `• ${name}`).join("\n")}`
    : "Réunion pour expliquer les documents nécessaires au visa.";

  try {
    const meet = await googleCalendar.createMeetEvent({
      title,
      description,
      startAt: new Date(),
      durationMinutes: 45,
      attendees: [student?.email, actor?.email]
    });
    const instructions = names.length
      ? `Documents visa à expliquer : ${names.join(", ")}.`
      : "Expliquer les documents nécessaires au visa.";
    const updated = await scheduleVisaPrepMeeting(auth, applicationId, {
      date: new Date().toISOString(),
      type: "ONLINE",
      location: meet.link,
      instructions
    });
    return { link: meet.link, calendarLink: meet.htmlLink || null, application: updated };
  } catch (error) {
    recentMeetRequests.delete(key);
    throw error;
  }
}

// §Visa — le RDV enregistre la date du rendez-vous obtenu auprès de
// l'ambassade/du consulat pour l'entretien visa. Peut être reprogrammée.
async function scheduleVisaEmbassyAppointment(auth, applicationId, payload) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  assertRdvOrAdmin(auth, application);
  assertVisaSchedulable(application);
  await paymentService.assertVisaGateOpen(application.student_id, application.country_id);

  const date = payload.date ? new Date(payload.date) : null;
  if (!date || Number.isNaN(date.getTime())) throw fail("Date/heure de rendez-vous invalide.", 400);

  const wasScheduled = Boolean(application.visa_embassy_appointment_at);
  const updated = await appRepo.update(applicationId, { visa_embassy_appointment_at: date });

  if (application.assigned_rdv_id) {
    await commissionService.awardCommission({
      userId: application.assigned_rdv_id,
      studentId: application.student_id,
      countryId: application.country_id,
      role: "RDV",
      stage: "VISA_SUBMITTED",
      applicationId
    });
  }

  // Avant la transmission au visa, l'étape visa est vide : l'historique garde le statut de la candidature.
  await recordHistory(
    applicationId,
    application.student_id,
    application.visa_status || application.status,
    application.visa_status || application.status,
    auth.sub,
    `Rendez-vous à l'ambassade ${wasScheduled ? "reprogrammé" : "enregistré"} le ${date.toLocaleString("fr-FR")}.`
  );
  await notifyStudent(
    updated,
    `Votre rendez-vous à l'ambassade pour l'entretien visa a été ${wasScheduled ? "reprogrammé" : "enregistré"} le ${date.toLocaleString("fr-FR")}.`,
    auth.sub
  );

  try {
    const student = await userRepo.findById(application.student_id);
    if (student?.email) {
      const sent = await emailService.sendVisaEmbassyAppointmentEmail(student.email, student.prenom, {
        dateLabel: date.toLocaleString("fr-FR", { weekday: "long", day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })
      });
      await keepMailCopy(student.id, sent);
    }
  } catch (err) {
    logger.error("Échec de l'envoi de l'email de rendez-vous ambassade", { message: err.message, stack: err.stack });
  }

  return dto({ ...updated, country_name: (await countryRepo.findById(updated.country_id))?.name, university_name: (await universityRepo.findById(updated.university_id))?.name });
}

// Vue "mes dossiers" pour un RDV : toutes les candidatures qui lui sont
// assignées, tous étudiants confondus.
// L'étudiant a vu la célébration de son acceptation (université ou visa).
async function markCelebrated(auth, applicationId, kind) {
  const application = await appRepo.findById(applicationId);
  if (!application || application.student_id !== auth.sub) throw fail("Candidature introuvable.", 404);
  const accepted = kind === "visa" ? application.visa_status === "ACCEPTED" : kind === "university" && application.status === "ACCEPTED";
  if (!accepted) throw fail("Cette acceptation n'existe pas.", 400);
  await appRepo.markCelebrated(applicationId, kind);
  return { ok: true };
}

// `rdvUserId` : un admin consulte le portefeuille d'un Gestionnaire de dossiers (page détail de l'employé).
async function listMineForRdv(auth, rdvUserId) {
  const roles = authRoles(auth);
  if (!roles.includes("RDV") && !roles.includes("ADMIN")) {
    throw fail("Action réservée au Gestionnaire de dossiers.", 403);
  }
  if (rdvUserId && !roles.includes("ADMIN")) throw fail("Action réservée à l'admin.", 403);
  const rows = await appRepo.listForRdv(rdvUserId || auth.sub);
  // Étudiant en attente (pause complète) : aucune tâche ne doit sortir pour lui jusqu'à la date de reprise.
  const holdUntil = await require("./studentHoldService").activeUntilByStudent([...new Set(rows.map((r) => r.student_id))]);
  return Promise.all(
    rows.map(async (r) => ({
      ...dto(r),
      studentHoldUntil: holdUntil.get(r.student_id) || null,
      studentName: `${r.student_prenom} ${r.student_nom}`.trim(),
      studentEmail: r.student_email,
      coverOwnerName: r.cover_owner_name || null,
      // Tranche visa non réglée : le dépôt du visa sera refusé tant qu'elle reste due.
      visaPaymentDue: (r.visa_status === "PREPARATION" || (r.status === "ACCEPTED" && !r.visa_status)) ? await paymentService.visaPaymentDue(r.student_id, r.country_id) : null,
      // Tranche inscription non réglée : le dépôt de la candidature sera refusé tant qu'elle reste due.
      registrationPaymentDue: r.status === "READY_TO_APPLY" ? await paymentService.registrationPaymentDue(r.student_id, r.country_id) : null,
      translationsPending: r.status === "READY_TO_APPLY" ? await translationRepo.pendingNames(r.student_id) : []
    }))
  );
}

// Refus à retenter plus tard (nouvelle session de la fac, nouveau dépôt de visa).
// Le dossier quitte le pipeline actif jusqu'à la date de relance : plus aucun
// retard, tâche ni KPI n'est calculé dessus. La tentative suivante reste liée.
async function postpone(auth, applicationId, payload) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  assertUniversityActor(auth, application);
  await assertApplicationAccess(auth, application);

  const visaRefused = application.visa_status === "REJECTED";
  // Dossier déjà reporté : on change seulement la date (et la rentrée / la note), le type de report reste le même.
  const alreadyPostponed = application.status === "POSTPONED";
  const kind = alreadyPostponed ? application.postponed_kind || (visaRefused ? "VISA" : "APPLICATION") : visaRefused ? "VISA" : "APPLICATION";
  const refused = alreadyPostponed || application.status === "REJECTED" || (visaRefused && ["ACCEPTED", "CLOSED"].includes(application.status));
  if (!refused) throw fail("Seul un dossier refusé peut être reporté.", 400);

  const retryOn = /^\d{4}-\d{2}-\d{2}$/.test(String(payload.retryOn || "")) ? String(payload.retryOn) : "";
  if (!retryOn || Number.isNaN(new Date(retryOn).getTime())) throw fail("La date de la nouvelle tentative est obligatoire.", 400);
  if (retryOn < new Date().toISOString().slice(0, 10)) throw fail("La date de la nouvelle tentative doit être dans le futur.", 400);
  const intake = String(payload.intake || "").trim().slice(0, 120);
  const note = String(payload.note || "").trim().slice(0, 1000);

  const updated = await appRepo.update(applicationId, {
    status: "POSTPONED",
    postponed_kind: kind,
    postponed_at: new Date(),
    retry_on: retryOn,
    retry_intake: intake || null,
    postponed_note: note || null,
    retry_reminder_sent_at: null,
    retry_due_notified_at: null
  });
  // Le vœu est libéré : l'étudiant n'a plus de candidature « en cours » ici.
  if (!alreadyPostponed && kind === "APPLICATION" && application.choice_id) await choiceRepo.withdraw(application.choice_id);
  await recordHistory(
    applicationId,
    application.student_id,
    application.status,
    "POSTPONED",
    auth.sub,
    `${kind === "VISA" ? "Visa" : "Candidature"} ${alreadyPostponed ? "— nouvelle date de tentative" : "reporté(e) : nouvelle tentative"} le ${retryOn}${intake ? ` (${intake})` : ""}.${note ? ` ${note}` : ""}`
  );
  await notifyStudent(
    application,
    `${kind === "VISA" ? "Votre visa sera redéposé" : "Votre candidature sera retentée"} le ${retryOn}.${intake ? ` Rentrée visée : ${intake}.` : ""} Votre conseiller vous recontactera.`
  );
  return dto({ ...updated, country_name: (await countryRepo.findById(updated.country_id))?.name, university_name: (await universityRepo.findById(updated.university_id))?.name });
}

// Relance d'un dossier reporté. Candidature : une NOUVELLE candidature (même
// université et filière) liée à l'ancienne. Visa : le dossier visa repart en
// préparation. Les commissions (une par étape et par pays) ne sont pas versées deux fois.
async function retryPostponed(auth, applicationId) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  assertUniversityActor(auth, application);
  await assertApplicationAccess(auth, application);
  if (application.status !== "POSTPONED") throw fail("Ce dossier n'est pas reporté.", 400);

  if (application.postponed_kind === "VISA") {
    const updated = await appRepo.update(applicationId, {
      status: "ACCEPTED",
      visa_status: "PREPARATION",
      visa_decision_at: null,
      visa_decision_reason: null,
      visa_submitted_at: null,
      postponed_kind: null,
      retry_on: null,
      attempt_number: (application.attempt_number || 1) + 1
    });
    await recordHistory(applicationId, application.student_id, "POSTPONED", "VISA_PREPARATION", auth.sub, `Nouvelle tentative visa (n°${updated.attempt_number}).`);
    return dto({ ...updated, country_name: (await countryRepo.findById(updated.country_id))?.name, university_name: (await universityRepo.findById(updated.university_id))?.name });
  }

  const created = await reapply(auth, applicationId, { universityId: application.university_id, fieldOfStudy: application.field_of_study });
  await appRepo.update(created.id, { retry_of_id: applicationId, attempt_number: (application.attempt_number || 1) + 1 });
  await appRepo.update(applicationId, { status: "CLOSED" });
  await recordHistory(applicationId, application.student_id, "POSTPONED", "CLOSED", auth.sub, "Remplacée par une nouvelle tentative.");
  return { ...created, retryOfId: applicationId, attemptNumber: (application.attempt_number || 1) + 1 };
}

// Rappel au RDV (et au conseiller) quand la date de relance approche : une seule fois.
async function sendRetryReminders() {
  const rows = await appRepo.listRetryDue(7);
  for (const row of rows) {
    const who = `${row.student_prenom} ${row.student_nom}`;
    const what = row.postponed_kind === "VISA" ? "Redéposer le visa" : "Retenter la candidature";
    const payload = {
      type: "APPLICATION_UPDATE",
      title: `${what} : ${who}`,
      body: `${row.university_name} (${row.country_name}) : nouvelle tentative prévue le ${dateOnly(row.retry_on)}.`
    };
    const link = notificationService.focusLink(`/rdv/etudiants/${row.student_id}`, "section:candidatures");
    if (row.assigned_rdv_id) await notificationService.notify(row.assigned_rdv_id, { ...payload, link, coverItem: row.student_id, coverScope: "RDV" });
    if (row.sales_id) await notificationService.notify(row.sales_id, { ...payload, link: notificationService.focusLink(`/conseiller/etudiants/${row.student_id}`, "section:candidatures") });
    await appRepo.update(row.id, { retry_reminder_sent_at: new Date() });
  }
}

// Date de nouvelle tentative atteinte (dossier refusé « Reporté ») : admin, conseiller et gestionnaire
// sont prévenus une fois ; le gestionnaire relance depuis la fiche (« Relancer maintenant »).
async function sendRetryDueNotifications() {
  const rows = await appRepo.listRetryReached();
  for (const row of rows) {
    const who = `${row.student_prenom} ${row.student_nom}`.trim();
    const what = row.postponed_kind === "VISA" ? "Redéposer le visa" : "Retenter la candidature";
    const payload = {
      type: "APPLICATION_UPDATE",
      title: `Date de report atteinte · ${what} : ${who}`,
      body: `${row.university_name} (${row.country_name}) : la nouvelle tentative était prévue le ${frDateOnly(row.retry_on)}. Relancez le dossier, changez la date ou abandonnez.`
    };
    if (row.assigned_rdv_id) await notificationService.notify(row.assigned_rdv_id, { ...payload, link: notificationService.focusLink(`/rdv/etudiants/${row.student_id}`, "section:candidatures"), coverItem: row.student_id, coverScope: "RDV" }).catch(() => undefined);
    if (row.sales_id) await notificationService.notify(row.sales_id, { ...payload, link: notificationService.focusLink(`/conseiller/etudiants/${row.student_id}`, "section:candidatures") }).catch(() => undefined);
    await notificationService.notifyAdmins({ ...payload, link: notificationService.focusLink(`/conseiller/etudiants/${row.student_id}`, "section:candidatures") }).catch(() => undefined);
    await appRepo.update(row.id, { retry_due_notified_at: new Date() });
  }
}

function frDateOnly(value) {
  const ymd = dateOnly(value);
  return ymd ? new Date(`${ymd}T12:00:00`).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" }) : "—";
}

function tunisDay(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function daysUntilTunis(date) {
  const today = Date.parse(`${tunisDay()}T12:00:00Z`);
  const target = Date.parse(`${tunisDay(new Date(date))}T12:00:00Z`);
  return Math.round((target - today) / 86400000);
}

// Jour J du rendez-vous ambassade : une simple notification au Gestionnaire de dossiers (une seule fois).
async function sendEmbassyDayNotifications() {
  const settingsRepo = require("../repositories/settingsRepository");
  const rows = await appRepo.listWithEmbassyAppointment();
  for (const row of rows) {
    if (!row.visa_embassy_appointment_at || !row.assigned_rdv_id) continue;
    if (daysUntilTunis(row.visa_embassy_appointment_at) !== 0) continue;
    const key = `visa_embassy_day_${row.id}_${tunisDay()}`;
    if (await settingsRepo.get(key)) continue;
    await settingsRepo.set(key, "1");
    const who = `${row.student_prenom || ""} ${row.student_nom || ""}`.trim() || "L'étudiant";
    const time = new Date(row.visa_embassy_appointment_at).toLocaleTimeString("fr-FR", { timeZone: "Africa/Tunis", hour: "2-digit", minute: "2-digit" });
    await notificationService.notify(row.assigned_rdv_id, {
      type: "VISA_EMBASSY_DAY",
      title: `Rendez-vous ambassade aujourd'hui : ${who}`,
      body: `${who} a son rendez-vous à l'ambassade aujourd'hui à ${time}.`,
      link: notificationService.focusLink(`/rdv/etudiants/${row.student_id}`, "section:visa-documents"),
      coverItem: row.student_id,
      coverScope: "RDV"
    });
  }
}

// La veille de la date d'étude du dossier par l'université (sans entretien prévu) : rappel au Gestionnaire.
async function sendStudyDateReminders() {
  const rows = await appRepo.listStudyDateTomorrow();
  for (const row of rows) {
    if (!row.assigned_rdv_id) continue;
    const who = `${row.student_prenom || ""} ${row.student_nom || ""}`.trim() || "L'étudiant";
    await notificationService.notify(row.assigned_rdv_id, {
      type: "STUDY_DATE_TOMORROW",
      title: `Dossier étudié demain : ${who}`,
      body: `${row.university_name} étudie le dossier de ${who} demain. Surveillez la plateforme de l'université.`,
      link: notificationService.focusLink(`/rdv/etudiants/${row.student_id}`, "section:candidatures"),
      coverItem: row.student_id,
      coverScope: "RDV"
    });
    await appRepo.update(row.id, { study_reminded_for: row.study_date });
  }
}

// Chaque jour, durant les 7 jours qui précèdent le rendez-vous visa, si les
// documents visa obligatoires ne sont pas tous déposés : notification au
// Gestionnaire de dossiers, au conseiller, à l'étudiant et aux administrateurs,
// plus un WhatsApp à l'étudiant quand sa fenêtre de 24 h est ouverte.
async function sendVisaDocumentReminders() {
  const settingsRepo = require("../repositories/settingsRepository");
  const notificationRepo = require("../repositories/notificationRepository");
  const whatsappService = require("./whatsappService");
  const rows = await appRepo.listAcceptedWithAppointment();
  const adminIds = await notificationRepo.listActiveAdminIds();
  for (const row of rows) {
    const soon = [row.visa_embassy_appointment_at, row.visa_prep_meeting_at]
      .filter(Boolean)
      .map((value) => ({ value, days: daysUntilTunis(value) }))
      .filter((item) => item.days >= 0 && item.days <= 7)
      .sort((a, b) => a.days - b.days)[0];
    if (!soon) continue;
    const required = await studentDocRepo.findRequiredActiveVisaStatusesForCountry(row.country_id, row.student_id);
    const missing = required.filter((item) => item.status !== "SUBMITTED" && item.status !== "VALIDATED");
    if (!required.length || !missing.length) continue;
    const key = `visa_docs_daily_${row.id}_${tunisDay()}`;
    if (await settingsRepo.get(key)) continue;
    await settingsRepo.set(key, "1");
    const who = `${row.student_prenom || ""} ${row.student_nom || ""}`.trim() || "L'étudiant";
    const when = new Date(soon.value).toLocaleString("fr-FR", { timeZone: "Africa/Tunis", day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit" });
    const body = `${who} n'a pas encore déposé tous les documents visa (${missing.length} manquant${missing.length > 1 ? "s" : ""}) pour ${row.university_name}. Rendez-vous le ${when}.`;
    await notificationService.notify(row.student_id, {
      type: "VISA_DOCS_DUE",
      title: "Documents visa à déposer avant le rendez-vous",
      body,
      link: notificationService.focusLink("/documents?tab=visa", "section:visa-documents")
    });
    if (row.sales_id) {
      await notificationService.notify(row.sales_id, {
        type: "VISA_DOCS_DUE",
        title: `Documents visa manquants : ${who}`,
        body,
        link: notificationService.focusLink(`/conseiller/etudiants/${row.student_id}`, "section:visa-documents")
      });
    }
    if (row.assigned_rdv_id) {
      await notificationService.notify(row.assigned_rdv_id, {
        type: "VISA_DOCS_DUE",
        title: `Documents visa manquants : ${who}`,
        body,
        link: notificationService.focusLink(`/rdv/etudiants/${row.student_id}`, "section:visa-documents"),
        coverItem: row.student_id,
        coverScope: "RDV"
      });
    }
    const already = new Set([row.student_id, row.sales_id, row.assigned_rdv_id].filter(Boolean));
    const admins = adminIds.filter((id) => !already.has(id));
    if (admins.length) {
      await notificationService.notify(admins, {
        type: "VISA_DOCS_DUE",
        title: `Documents visa manquants : ${who}`,
        body,
        link: notificationService.focusLink(`/conseiller/etudiants/${row.student_id}`, "section:visa-documents")
      });
    }
    try {
      await whatsappService.sendReminderToStudent(
        row.student_id,
        row.student_phone,
        `${body} Déposez-les dans votre espace SM Edu Travel.`
      );
    } catch (error) {
      logger.error("Échec du WhatsApp de rappel documents visa", { message: error.message, applicationId: row.id });
    }
  }
}

function moneyAmount(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function trancheView(due, paid) {
  const dueN = moneyAmount(due);
  const paidN = moneyAmount(paid);
  const remaining = Math.max(0, Math.round((dueN - paidN) * 100) / 100);
  return { due: dueN, paid: paidN, remaining, complete: paidN + 0.001 >= dueN };
}

function fullName(user) {
  if (!user) return null;
  const name = `${user.prenom || ""} ${user.nom || ""}`.trim();
  return name || null;
}

// Récapitulatif lu avant le formulaire de dépôt : une ligne par document de
// CE pays et de CETTE université, sans fusionner avec un autre pays.
async function depositRecap(auth, applicationId) {
  const application = await appRepo.findById(applicationId);
  if (!application) throw fail("Candidature introuvable.", 404);
  await assertApplicationAccess(auth, application);

  const [student, profile, country, university, rdv, rows, translations, plan] = await Promise.all([
    userRepo.findById(application.student_id),
    studentRepo.findByUserId(application.student_id),
    countryRepo.findById(application.country_id),
    universityRepo.findById(application.university_id),
    application.assigned_rdv_id ? userRepo.findById(application.assigned_rdv_id) : Promise.resolve(null),
    studentDocRepo.listDossierStatusesForDeposit(application.country_id, application.university_id, application.student_id),
    translationRepo.listForStudent(application.student_id),
    paymentRepo.findPlanCovering(application.student_id, application.country_id)
  ]);
  const sales = profile?.assigned_sales_id ? await userRepo.findById(profile.assigned_sales_id) : null;
  const translationOf = (name, universityId) => translations.find((t) => t.doc_name === name && (t.university_id || null) === (universityId || null));

  const documents = rows.map((row) => {
    const translation = translationOf(row.name, row.university_id);
    return {
      name: row.name,
      required: row.required,
      status: row.status,
      originalFilename: row.original_filename || null,
      universityName: row.university_name || null,
      translationStatus: translation ? translation.status : null
    };
  });

  const payment = plan
    ? {
        currency: plan.currency,
        tranche1: trancheView(plan.tranche1_due, plan.paid1),
        tranche2: trancheView(plan.tranche2_due, plan.paid2)
      }
    : null;

  const missing = documents.filter((d) => d.required && d.status !== "VALIDATED");
  const translationsPending = documents.filter((d) => d.translationStatus && d.translationStatus !== "VALIDATED");
  const ready = application.status === "READY_TO_APPLY" && missing.length === 0 && translationsPending.length === 0 && (!payment || payment.tranche1.complete);

  return {
    student: {
      name: fullName(student) || "—",
      email: student?.email || null,
      phone: profile?.phone || null,
      city: profile?.city || null,
      nationality: profile?.nationality || null,
      passportNumber: profile?.passport_number || null,
      passportExpiresOn: dateOnly(profile?.passport_expires_on),
      currentStudyLevel: profile?.current_study_level || null,
      lastDiploma: profile?.last_diploma || null,
      targetLevel: profile?.target_level || null,
      targetField: profile?.target_field || null,
      annualBudget: profile?.annual_budget || null,
      french: profile?.language_level_french || null,
      english: profile?.language_level_english || null,
      italian: profile?.language_level_italian || null,
      salesName: fullName(sales)
    },
    application: {
      universityName: university?.name || "—",
      fieldOfStudy: application.field_of_study || null,
      countryName: country?.name || "—",
      programmeTitle: null,
      rdvName: fullName(rdv),
      status: application.status
    },
    payment,
    documents,
    ready
  };
}

module.exports = {
  openVisaFile,
  openReadyVisaFiles,
  markPaymentContacted,
  setPaymentFollowup,
  sendPaymentFollowups,
  markCelebrated,
  depositRecap,
  updatePortalAccount,
  correctDepositedApplication,
  removeDepositedApplication,
  markTranslationDone,
  postpone,
  retryPostponed,
  sendRetryReminders,
  sendRetryDueNotifications,
  sendVisaDocumentReminders,
  sendEmbassyDayNotifications,
  sendStudyDateReminders,
  checkAndAdvanceReadyToApply,
  maybeAdvanceVisaAfterDocs,
  assignRdv,
  suggestRdv,
  scheduleStaffMeet,
  createMeetLink,
  listMineForRdv,
  listForStudent,
  getHistoryForStudent,
  markApplied,
  scheduleInterview,
  completeInterview,
  markAccepted,
  markRejected,
  closeApplication,
  reapply,
  markVisaSubmitted,
  markVisaAccepted,
  markVisaRejected,
  scheduleVisaPrepMeeting,
  launchVisaExplainMeet,
  scheduleVisaEmbassyAppointment
};
