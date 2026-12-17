const interviewRepo = require("../repositories/studentInterviewRepository");
const userRoleRepo = require("../repositories/userRoleRepository");
const userRepo = require("../repositories/userRepository");
const studentRepo = require("../repositories/studentRepository");
const notificationService = require("./notificationService");
const { authRoles, canAccessStudent } = require("../security/rbac");
const { canViewStudent } = require("../security/studentView");
const logger = require("../logger");

// Entretien d'orientation : déclenché quand les documents du pays sont validés pour un étudiant
// qui n'a encore aucune université. Le RDV (attribué selon le pays) s'entretient avec lui,
// puis choisit 1 à 3 universités et leur filière.

const MAX_PICKS = 3;

function fail(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function dto(row) {
  return {
    id: row.id,
    studentId: row.student_id,
    studentName: `${row.prenom || ""} ${row.nom || ""}`.trim(),
    studentEmail: row.email,
    countryId: row.country_id,
    countryName: row.country_name,
    rdvId: row.rdv_id,
    rdvName: row.rdv_prenom ? `${row.rdv_prenom} ${row.rdv_nom || ""}`.trim() : null,
    rdvEmail: row.rdv_email || null,
    rdvPhone: row.rdv_phone || null,
    confirmedAt: row.confirmed_at,
    status: row.status,
    scheduledAt: row.scheduled_at,
    meetLink: row.meet_link,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    // Université écrite par l'étudiant dans sa fiche : simple proposition, à valider pendant la réunion.
    proposal: row.proposed_university
      ? { universityName: row.proposed_university, fieldOfStudy: row.proposed_field || "" }
      : null
  };
}

async function pickRdv(countryId) {
  const specialists = await userRoleRepo.findRdvByCoverage([countryId]);
  if (specialists.length) return specialists[0];
  const anyRdv = await userRoleRepo.findLeastLoadedActiveRdv();
  return anyRdv[0] || null;
}

async function notifySalesToConfirm(studentId, country, rdvName) {
  const profile = await studentRepo.ensureProfile(studentId);
  const student = await userRepo.findById(studentId);
  const name = student ? `${student.prenom} ${student.nom}`.trim() : "Un étudiant";
  const payload = {
    type: "INTERVIEW_TO_CONFIRM",
    title: "Choisir le Gestionnaire de dossiers",
    body: `${name} (${country.name}) : choisissez le Gestionnaire de dossiers qui fera l'entretien d'orientation et le suivra jusqu'à la fin. ${rdvName ? `Proposé : ${rdvName}.` : "Aucun Gestionnaire de dossiers disponible pour l'instant."}`,
    link: notificationService.focusLink(`/conseiller/etudiants/${studentId}`, "section:choose-rdv")
  };
  if (profile.assigned_sales_id) await notificationService.notify(profile.assigned_sales_id, payload).catch(() => {});
  else await notificationService.notifyAdmins(payload).catch(() => {});
}

// Le Gestionnaire de dossiers déjà choisi pour cet étudiant (et toujours actif) : il le suit jusqu'à la fin.
async function chosenManager(studentId, countryId) {
  const id = await interviewRepo.findConfirmedRdvId(studentId, countryId);
  if (!id) return null;
  const user = await userRepo.findById(id);
  if (!user || user.is_active === false) return null;
  return (await userRoleRepo.getEffectiveRoles(user)).includes("RDV") ? user : null;
}

async function notifyManager(rdvId, studentId, countryName) {
  const student = await userRepo.findById(studentId);
  const name = student ? `${student.prenom} ${student.nom}`.trim() : "Un étudiant";
  await notificationService.notify(rdvId, {
    type: "INTERVIEW_ASSIGNED",
    title: "Entretien à organiser",
    body: `${name} (${countryName}) : planifiez la réunion d'orientation, puis saisissez avec lui les universités choisies.`,
    link: notificationService.focusLink(`/rdv/etudiants/${studentId}`, "section:interviews"),
    coverItem: studentId,
    coverScope: "RDV"
  }).catch((err) => logger.error("Notification d'entretien échouée", { message: err.message }));
}

// Appelé quand les documents d'un pays sont tous validés et que l'étudiant n'a aucun vœu.
// Le conseiller choisit le Gestionnaire de dossiers une seule fois ; ensuite la même personne est reprise
// automatiquement (nouvel entretien, autre pays, candidatures, visa).
async function requestInterview(studentId, country) {
  const existing = (await interviewRepo.listForStudent(studentId)).find((i) => i.country_id === country.id);
  if (existing && existing.status !== "COMPLETED") {
    // Personne n'était disponible à la création : on réessaie dès que possible.
    if (!existing.rdv_id) {
      const rdv = await pickRdv(country.id);
      if (rdv) {
        await interviewRepo.update(existing.id, { rdv_id: rdv.id });
        await notifySalesToConfirm(studentId, country, `${rdv.prenom} ${rdv.nom}`.trim());
      }
    }
    return existing;
  }

  const manager = await chosenManager(studentId, country.id);
  const proposed = manager || (await pickRdv(country.id));
  const proposedName = proposed ? `${proposed.prenom} ${proposed.nom}`.trim() : null;
  let interview = existing;
  if (existing) {
    // Toutes ses candidatures ont été refusées ou retirées : l'entretien est rouvert.
    await interviewRepo.update(existing.id, {
      status: "PENDING", completed_at: null, scheduled_at: null, meet_link: null,
      rdv_id: proposed?.id || null, confirmed_at: manager ? new Date() : null, confirmed_by: manager ? existing.confirmed_by : null
    });
  } else {
    interview = await interviewRepo.createIfMissing({ studentId, countryId: country.id, rdvId: proposed?.id });
    if (!interview) return null;
    if (manager) await interviewRepo.update(interview.id, { confirmed_at: new Date() });
  }

  if (manager) await notifyManager(manager.id, studentId, country.name);
  else await notifySalesToConfirm(studentId, country, proposedName);
  return interview;
}

async function accessibleToSales(auth, studentId) {
  const roles = authRoles(auth);
  if (roles.includes("ADMIN")) return;
  const profile = await studentRepo.ensureProfile(studentId);
  if (!canAccessStudent(auth, studentId, profile.assigned_sales_id)) throw fail("Vous n'avez pas accès à ce dossier.", 403);
}

// Entretiens du dossier : le Gestionnaire de dossiers choisi, et les choix possibles pour le pays (spécialistes d'abord).
async function listForStaff(auth, studentId) {
  const profile = await studentRepo.ensureProfile(studentId);
  if (!(await canViewStudent(auth, studentId, profile.assigned_sales_id))) throw fail("Vous n'avez pas accès à ce dossier.", 403);
  const rows = await interviewRepo.listForStudent(studentId);
  const result = [];
  // Requêtes partagées : la liste de tous les RDV une seule fois, et un seul appel par pays.
  const allRdv = rows.length ? await userRoleRepo.findLeastLoadedActiveRdv() : [];
  const specialistsByCountry = new Map();
  for (const row of rows) {
    if (!specialistsByCountry.has(row.country_id)) specialistsByCountry.set(row.country_id, await userRoleRepo.findRdvForCountry(row.country_id));
    const specialists = specialistsByCountry.get(row.country_id);
    const specialistIds = new Set(specialists.map((r) => r.id));
    const others = allRdv.filter((r) => !specialistIds.has(r.id));
    const option = (r, specialist) => ({ id: r.id, name: `${r.prenom} ${r.nom}`.trim(), specialist, activeLoad: r.active_load });
    result.push({ ...dto(row), options: [...specialists.map((r) => option(r, true)), ...others.map((r) => option(r, false))] });
  }
  return result;
}

// Confirme (ou change) le RDV qui prend le dossier.
async function assignRdv(auth, id, payload) {
  const interview = await interviewRepo.findById(id);
  if (!interview) throw fail("Entretien introuvable.", 404);
  await accessibleToSales(auth, interview.student_id);
  if (interview.status === "COMPLETED") throw fail("Les universités ont déjà été choisies pour cet étudiant.", 400);
  // Le conseiller choisit une seule fois ; seul un administrateur peut ensuite changer.
  if (interview.confirmed_at && !authRoles(auth).includes("ADMIN")) {
    throw fail("Le Gestionnaire de dossiers a déjà été choisi pour cet étudiant.", 403);
  }
  const rdvId = payload.rdvId || interview.rdv_id;
  if (!rdvId) throw fail("Choisissez un Gestionnaire de dossiers.", 400);
  const rdvUser = await userRepo.findById(rdvId);
  if (!rdvUser || rdvUser.is_active === false || !(await userRoleRepo.getEffectiveRoles(rdvUser)).includes("RDV")) {
    throw fail("Ce Gestionnaire de dossiers n'est pas disponible.", 400);
  }
  const changed = rdvId !== interview.rdv_id;
  const firstConfirmation = !interview.confirmed_at;
  if (!changed && !firstConfirmation) return dto(interview);

  const fields = { rdv_id: rdvId, confirmed_at: new Date(), confirmed_by: auth.sub };
  if (changed) Object.assign(fields, { status: "PENDING", scheduled_at: null, meet_link: null });
  await interviewRepo.update(id, fields);

  const name = `${interview.prenom} ${interview.nom}`.trim();
  await notificationService.notify(rdvId, {
    type: "INTERVIEW_ASSIGNED",
    title: "Entretien à organiser",
    body: `${name} (${interview.country_name}) : planifiez la réunion d'orientation, puis saisissez avec lui les universités choisies.`,
    link: notificationService.focusLink(`/rdv/etudiants/${interview.student_id}`, "section:interviews"),
    coverItem: interview.student_id,
    coverScope: "RDV"
  }).catch((err) => logger.error("Notification d'entretien (RDV) échouée", { message: err.message }));
  if (changed && interview.rdv_id && interview.confirmed_at) {
    await notificationService.notify(interview.rdv_id, {
      type: "INTERVIEW_REASSIGNED",
      title: "Dossier réattribué",
      body: `${name} (${interview.country_name}) a été confié à un autre Gestionnaire de dossiers.`,
      link: notificationService.focusLink(`/rdv/etudiants/${interview.student_id}`, "section:interviews")
    }).catch(() => {});
  }
  if (firstConfirmation) {
    await notificationService.notify(interview.student_id, {
      type: "INTERVIEW_ASSIGNED",
      title: "Votre Gestionnaire de dossiers",
      body: `Votre Gestionnaire de dossiers ${rdvUser.prenom} ${rdvUser.nom} va vous contacter pour un entretien afin de choisir ensemble votre université en ${interview.country_name}. En attendant, déposez vos documents.`,
      link: notificationService.focusLink("/espace", "section:progression")
    }).catch(() => {});
  }
  return dto(await interviewRepo.findById(id));
}

async function assertHandler(auth, interview) {
  const roles = authRoles(auth);
  if (roles.includes("ADMIN")) return;
  if (roles.includes("RDV") && (await interviewRepo.rdvHasStudent(auth.sub, interview.student_id))) return;
  throw fail("Cet entretien n'est pas le vôtre.", 403);
}

async function listMineForRdv(auth) {
  const rows = authRoles(auth).includes("ADMIN") && !authRoles(auth).includes("RDV")
    ? await interviewRepo.listAllPending()
    : await interviewRepo.listForRdv(auth.sub);
  return rows.map(dto);
}

async function listForStudent(studentId) {
  return (await interviewRepo.listForStudent(studentId)).map(dto);
}

async function schedule(auth, id, payload) {
  const interview = await interviewRepo.findById(id);
  if (!interview) throw fail("Entretien introuvable.", 404);
  await assertHandler(auth, interview);
  if (interview.status === "COMPLETED") throw fail("Cet entretien est déjà terminé.", 400);
  const date = payload.date ? new Date(payload.date) : null;
  if (!date || Number.isNaN(date.getTime())) throw fail("Date/heure invalide.", 400);
  let link = null;
  if (payload.link) {
    try {
      const url = new URL(String(payload.link).trim());
      if (url.protocol !== "https:") throw new Error();
      link = url.toString();
    } catch {
      throw fail("Le lien doit commencer par https://", 400);
    }
  }
  await interviewRepo.update(id, { status: "SCHEDULED", scheduled_at: date, meet_link: link, choice_reminded_at: null });
  await notificationService.notify(interview.student_id, {
    type: "INTERVIEW_SCHEDULED",
    title: "Entretien programmé",
    body: `Votre entretien d'orientation (${interview.country_name}) est prévu le ${date.toLocaleString("fr-FR")}.${link ? " Un lien de visio est disponible dans votre espace." : ""}`,
    link: notificationService.focusLink("/espace", "section:progression")
  }).catch(() => {});
  return dto(await interviewRepo.findById(id));
}

// picks : [{ countryId?, universityId | universityName, fieldOfStudy }], 1 à 3.
// Chaque ligne peut être dans un autre pays que celui de l'entretien (même Gestionnaire, même paiement).
async function chooseUniversities(auth, id, payload) {
  const interview = await interviewRepo.findById(id);
  if (!interview) throw fail("Entretien introuvable.", 404);
  await assertHandler(auth, interview);
  if (interview.status === "COMPLETED") throw fail("Les universités ont déjà été choisies pour cet entretien.", 400);
  const picks = Array.isArray(payload.picks) ? payload.picks : [];
  if (picks.length < 1 || picks.length > MAX_PICKS) throw fail(`Choisissez entre 1 et ${MAX_PICKS} universités.`, 400);

  const countryRepo = require("../repositories/countryRepository");
  const countries = new Map();
  for (const pick of picks) {
    const countryId = pick.countryId || interview.country_id;
    if (countries.has(countryId)) continue;
    const country = await countryRepo.findById(countryId);
    if (!country || !country.active) throw fail("Pays introuvable ou inactif.", 400);
    countries.set(countryId, country);
  }

  const choiceService = require("./universityChoiceService");
  const current = await choiceService.listForStudent(auth, interview.student_id);
  if (current.used + picks.length > choiceService.MAX_ACTIVE_CHOICES) {
    throw fail(`L'étudiant a déjà ${current.used} candidature(s) en cours : maximum ${choiceService.MAX_ACTIVE_CHOICES} en même temps.`, 409);
  }
  for (const pick of picks) {
    try {
      await choiceService.addChoice(auth, interview.student_id, {
        countryId: pick.countryId || interview.country_id,
        universityId: pick.universityId,
        universityName: pick.universityName,
        fieldOfStudy: pick.fieldOfStudy
      });
    } catch (error) {
      // Déjà ajoutée lors d'une tentative précédente interrompue : on poursuit.
      if (error.status === 409 && /font déjà partie/.test(error.message)) continue;
      throw error;
    }
  }
  await interviewRepo.update(id, { status: "COMPLETED", completed_at: new Date() });

  const profile = await studentRepo.ensureProfile(interview.student_id);
  const where = [...countries.values()].map((c) => c.name).join(", ");
  const body = `Entretien terminé : ${picks.length} université${picks.length > 1 ? "s" : ""} choisie${picks.length > 1 ? "s" : ""} (${where}). Vous pouvez maintenant déposer les documents propres à chaque université.`;
  await notificationService.notify(interview.student_id, { type: "INTERVIEW_COMPLETED", title: "Universités choisies", body, link: notificationService.focusLink("/espace", "section:progression") }).catch(() => {});
  if (profile.assigned_sales_id) {
    await notificationService.notify(profile.assigned_sales_id, {
      type: "INTERVIEW_COMPLETED",
      title: "Universités choisies",
      body: `${interview.prenom} ${interview.nom} : ${body}`,
      link: notificationService.focusLink(`/conseiller/etudiants/${interview.student_id}`, "section:choices")
    }).catch(() => {});
  }
  return dto(await interviewRepo.findById(id));
}

// Fin de l'onboarding : l'étudiant n'a encore aucune université. Le conseiller choisit tout de suite
// le Gestionnaire de dossiers, qui fera la réunion d'orientation (les documents propres à chaque
// université dépendent de ce choix). Les documents du pays se déposent en parallèle.
async function startOrientation(studentId) {
  const profile = await studentRepo.ensureProfile(studentId);
  if (!profile.onboarding_completed) return null;
  if (await require("../repositories/universityChoiceRepository").hasAnyForStudent(studentId)) return null;
  if ((await require("../repositories/universityApplicationRepository").listForStudent(studentId)).length) return null;
  const countryName = (profile.preferred_countries || [])[0];
  if (!countryName) return null;
  const country = await require("../repositories/countryRepository").findByNameCaseInsensitive(countryName);
  if (!country || !country.active) return null;
  if ((await interviewRepo.listForStudent(studentId)).some((i) => i.country_id === country.id)) return null;
  return requestInterview(studentId, country);
}

// Étudiants déjà onboardés sans université, ni candidature, ni entretien (avant ce parcours) :
// ils reçoivent eux aussi l'action « Choisir le Gestionnaire de dossiers ». Sans effet s'il n'y en a plus.
async function startMissingOrientations() {
  const ids = await interviewRepo.listStudentsWithoutOrientation();
  for (const studentId of ids) {
    await startOrientation(studentId).catch((err) => logger.error("Entretien d'orientation non créé", { studentId, message: err.message }));
  }
  return ids.length;
}

// Réunion passée depuis plus de 24 h et aucune université saisie : rappel au Gestionnaire de dossiers
// et à l'admin, une seule fois (remis à zéro si la réunion est reprogrammée).
async function sendChoiceReminders() {
  const rows = await interviewRepo.listChoiceReminderDue();
  const onHold = await require("../repositories/studentHoldRepository").activeStudentIds(rows.map((r) => r.student_id));
  for (const row of rows) {
    if (onHold.has(row.student_id)) continue; // dossier « En attente » : pas de rappel pendant la pause
    const name = `${row.prenom || ""} ${row.nom || ""}`.trim() || "Un étudiant";
    const when = new Date(row.scheduled_at).toLocaleString("fr-FR", { day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit" });
    const rdvName = row.rdv_prenom ? `${row.rdv_prenom} ${row.rdv_nom || ""}`.trim() : "le Gestionnaire de dossiers";
    await notificationService.notify(row.rdv_id, {
      type: "INTERVIEW_CHOICE_MISSING",
      title: `Universités à saisir : ${name}`,
      body: `La réunion d'orientation du ${when} (${row.country_name}) est passée, mais aucune université n'est saisie. Saisissez les universités choisies avec l'étudiant.`,
      link: notificationService.focusLink(`/rdv/etudiants/${row.student_id}`, "section:interviews"),
      coverItem: row.student_id,
      coverScope: "RDV"
    }).catch((err) => logger.error("Rappel d'universités (gestionnaire) échoué", { message: err.message }));
    await notificationService.notifyAdmins({
      type: "INTERVIEW_CHOICE_MISSING",
      title: `Universités non saisies : ${name}`,
      body: `Réunion d'orientation du ${when} (${row.country_name}) passée avec ${rdvName}, mais aucune université n'est saisie.`,
      link: notificationService.focusLink(`/conseiller/etudiants/${row.student_id}`, "section:interviews")
    }).catch((err) => logger.error("Rappel d'universités (admin) échoué", { message: err.message }));
    await interviewRepo.update(row.id, { choice_reminded_at: new Date() });
  }
}

module.exports = { listForStaff, assignRdv, requestInterview, listMineForRdv, listForStudent, schedule, chooseUniversities, startOrientation, startMissingOrientations, sendChoiceReminders };
