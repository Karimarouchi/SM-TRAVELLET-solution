const repo = require("../repositories/salesDashboardRepository");
const salesActions = require("./salesActionService");
const { SNOOZABLE_KEYS } = salesActions;
const settings = require("../repositories/settingsRepository");
const passport = require("./passport");
const paymentService = require("./paymentService");
const { PIPELINE_STAGES, currentApplication, stageForStudent } = require("./pipelineStage");
const applicationBlockers = require("./applicationBlockersService");
const intakes = require("./intakes");

const DAY_MS = 24 * 3600 * 1000;

function daysSince(value) {
  if (!value) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / DAY_MS));
}

function plural(n, one, many = `${one}s`) {
  return `${n} ${n > 1 ? many : one}`;
}

// Ce qu'il faut traiter pour un étudiant, des plus urgents aux moins urgents.
// « tone » colore la ligne (danger / warning / info), « weight » ordonne la liste.
// Relance de paiement visa à afficher : jamais contacté, ou relance arrivée à échéance (date choisie, sinon 4 jours après).
function paymentChaseDue(app, now = new Date()) {
  if (!app.payment_contacted_at) return true;
  if (app.payment_followup_on) return new Date(app.payment_followup_on).setHours(0, 0, 0, 0) <= now.getTime();
  return now.getTime() >= new Date(app.payment_contacted_at).getTime() + 4 * 24 * 3600 * 1000;
}

function attentionFor({ student, docs, snoozed = new Set(), paymentBlocked = false, payment, stage, passportInfo, stalledDays, awaitingVisaDocs, paymentChase = [], registrationChase = [], targetIntake = "", gender = "", awaitingRdv = null }) {
  const items = [];
  // Onboarding terminé : le conseiller choisit le Gestionnaire de dossiers qui fera la réunion d'orientation.
  // Jamais masquée : elle disparaît seulement quand le choix est fait.
  if (awaitingRdv) {
    items.push({
      key: "choose-rdv", tone: "warning", weight: 93, action: "choose-rdv",
      text: `${awaitingRdv.countryName} : choisir qui fera l'entretien d'orientation${awaitingRdv.proposedName ? ` (proposé : ${awaitingRdv.proposedName})` : ""}`,
      interviewId: awaitingRdv.id,
      proposedRdvId: awaitingRdv.proposedId,
      rdvOptions: awaitingRdv.options
    });
  }
  // Candidature prête mais tranche 1 non réglée : contacter l'étudiant (même mécanique que la tranche visa).
  if (registrationChase.length) {
    const first = registrationChase[0];
    items.push({ key: "registration-payment", tone: "danger", weight: 99, text: `Candidature ${first.university_name} : tranche 1 non réglée, contactez l'étudiant`, action: "payment-contact", applicationId: first.id });
  }
  // Accepté mais tranche visa non réglée : contacter l'étudiant (le clic ouvre WhatsApp puis masque l'action).
  if (paymentChase.length) {
    const first = paymentChase[0];
    items.push({ key: "visa-payment", tone: "danger", weight: 99, text: `Accepté à ${first.university_name} : tranche visa non réglée, contactez l'étudiant`, action: "payment-contact", applicationId: first.id });
  }
  if (docs.toReview > 0) {
    items.push({ key: "docs-review", tone: "warning", weight: 90, text: `${plural(docs.toReview, "document")} à valider` });
  }
  // Le retard de paiement d'un dossier bloqué est déjà couvert par la relance « tranche 1 / 2 » : pas de doublon.
  if (payment?.late && !paymentBlocked) {
    items.push({ key: "payment", tone: "danger", weight: 95, text: "Paiement en retard" });
  }
  if (passportInfo.status === "EXPIRED") {
    items.push({ key: "passport", tone: "danger", weight: 80, text: "Passeport expiré" });
  } else if (passportInfo.status === "EXPIRING") {
    items.push({ key: "passport", tone: "warning", weight: 60, text: "Passeport à renouveler" });
  }
  if (!student.onboardingCompleted) {
    const days = daysSince(student.createdAt);
    if (days >= 2) items.push({ key: "onboarding", tone: "info", weight: 50, text: `Onboarding non terminé depuis ${plural(days, "jour")}` });
  } else if (stage === "no_application") {
    const days = daysSince(student.onboardingCompletedAt || student.createdAt);
    if (days >= stalledDays) items.push({ key: "stalled", tone: "warning", weight: 70, text: `Sans candidature depuis ${plural(days, "jour")}` });
  }
  // Une candidature acceptée dont les documents visa ne sont pas encore validés : à traiter,
  // même si l'étudiant a une autre candidature plus récente (reportée, refusée...).
  if (awaitingVisaDocs.length) {
    const first = awaitingVisaDocs[0];
    const more = awaitingVisaDocs.length > 1 ? ` (+${awaitingVisaDocs.length - 1})` : "";
    items.push({ key: "visa-docs", tone: "warning", weight: 88, text: `Accepté à ${first.university_name} : valider les documents visa${more}` });
  }
  // Session de départ vide ou terminée : le conseiller choisit la nouvelle (dossiers en cours seulement).
  if (stage !== "completed" && intakes.needsUpdate(targetIntake)) {
    items.push({
      key: "intake", tone: "warning", weight: 55, action: "intake",
      text: targetIntake ? `Session ${targetIntake} terminée : choisir la nouvelle session` : "Session de départ à renseigner"
    });
  }
  // Genre manquant (anciens comptes créés avant qu'il soit demandé) : le conseiller
  // le renseigne en un clic. Les nouveaux comptes le choisissent à l'onboarding.
  if (student.onboardingCompleted && gender !== "MALE" && gender !== "FEMALE") {
    items.push({ key: "gender", tone: "info", weight: 45, action: "gender", text: "Genre à renseigner : homme ou femme ?" });
  }
  if (stage === "visa_rejected" || stage === "rejected") {
    items.push({ key: "rejected", tone: "danger", weight: 65, text: stage === "visa_rejected" ? "Visa refusé : proposer une suite" : "Candidature refusée : proposer une autre faculté" });
  }
  // Actions réglées par un contact : masquées jusqu'au lendemain de la date de relance choisie.
  return items
    .map((item) => (SNOOZABLE_KEYS.includes(item.key) ? { ...item, snoozable: true } : item))
    .filter((item) => !(item.snoozable && snoozed.has(`${student.id}:${item.key}`)))
    .sort((a, b) => b.weight - a.weight);
}

// Entretiens d'orientation en attente du choix du Gestionnaire de dossiers, avec les choix possibles
// (spécialistes du pays d'abord, puis les autres du moins chargé au plus chargé).
async function awaitingRdvChoices(studentIds) {
  const interviewRepo = require("../repositories/studentInterviewRepository");
  const userRoleRepo = require("../repositories/userRoleRepository");
  const pending = await interviewRepo.listAwaitingRdvChoice(studentIds);
  const byStudent = new Map();
  if (!pending.length) return byStudent;
  const everyone = await userRoleRepo.findLeastLoadedActiveRdv();
  const optionsByCountry = new Map();
  for (const interview of pending) {
    if (byStudent.has(interview.student_id)) continue;
    if (!optionsByCountry.has(interview.country_id)) {
      const specialists = await userRoleRepo.findRdvForCountry(interview.country_id);
      const ids = new Set(specialists.map((r) => r.id));
      const option = (r, specialist) => ({ id: r.id, name: `${r.prenom} ${r.nom}`.trim(), specialist, activeLoad: Number(r.active_load || 0) });
      optionsByCountry.set(interview.country_id, [...specialists.map((r) => option(r, true)), ...everyone.filter((r) => !ids.has(r.id)).map((r) => option(r, false))]);
    }
    byStudent.set(interview.student_id, {
      id: interview.id,
      countryName: interview.country_name,
      proposedId: interview.rdv_id || null,
      proposedName: interview.rdv_prenom ? `${interview.rdv_prenom} ${interview.rdv_nom || ""}`.trim() : null,
      options: optionsByCountry.get(interview.country_id)
    });
  }
  return byStudent;
}

async function getOverview(auth) {
  const salesId = auth.sub;
  const [rows, docRows, appRows, choiceRows, plans, stalled, blockedKeys, registrationKeys, visaDocRows] = await Promise.all([
    repo.listStudents(salesId),
    repo.documentCounts(salesId),
    repo.activeApplications(salesId),
    repo.choiceCounts(salesId),
    paymentService.listPlans({ handledBy: auth }),
    settings.getStalledAlertConfig(),
    paymentService.blockedVisaKeys(),
    paymentService.blockedRegistrationKeys(),
    repo.submittedVisaDocKeys(salesId)
  ]);
  // Étudiant+pays ayant un document visa réellement déposé et en attente de validation.
  const submittedVisaKeys = new Set(visaDocRows.map((r) => `${r.student_id}:${r.country_id}`));

  const docsBy = new Map(docRows.map((r) => [r.student_id, { toReview: Number(r.to_review), rejected: Number(r.rejected), validated: Number(r.validated) }]));
  const appsBy = new Map();
  for (const app of appRows) {
    const list = appsBy.get(app.student_id) || [];
    list.push(app);
    appsBy.set(app.student_id, list);
  }
  const choicesBy = new Map(choiceRows.map((r) => [r.student_id, r.n]));
  const plansBy = new Map();
  for (const plan of plans) {
    const list = plansBy.get(plan.studentId) || [];
    list.push(plan);
    plansBy.set(plan.studentId, list);
  }

  const snoozed = await salesActions.activeSnoozes(rows.map((r) => r.id));
  const inTranslation = await require("../repositories/translationRepository").studentsWithPending(rows.map((r) => r.id));
  const awaitingRdvBy = await awaitingRdvChoices(rows.map((r) => r.id));
  const holdUntil = await require("../repositories/studentHoldRepository").activeUntilByStudent(rows.map((r) => r.id));
  const students = rows.map((row) => {
    const apps = appsBy.get(row.id) || [];
    const latest = currentApplication(apps); // trié par mise à jour décroissante
    const student = {
      id: row.id,
      onboardingCompleted: Boolean(row.onboarding_completed),
      onboardingCompletedAt: row.onboarding_completed_at,
      createdAt: row.created_at,
      onHold: holdUntil.has(row.id)
    };
    const stage = stageForStudent(student, apps, blockedKeys, registrationKeys, inTranslation.has(row.id));
    const expiresOn = passport.formatExpiry(row.passport_expires_on);
    const passportStatus = passport.passportStatus({ hasPassport: row.has_passport, expiresOn });
    const parsedExpiry = expiresOn ? passport.parseExpiry(expiresOn) : null;
    const docs = docsBy.get(row.id) || { toReview: 0, rejected: 0, validated: 0 };
    const studentPlans = plansBy.get(row.id) || [];
    const payment = studentPlans.length
      ? {
          late: studentPlans.some((p) => p.late),
          status: studentPlans.every((p) => p.status === "PAID") ? "PAID" : studentPlans.some((p) => p.paidTotal > 0) ? "PARTIAL" : "UNPAID",
          remaining: studentPlans.filter((p) => p.dueNow > 0).map((p) => ({ currency: p.currency, amount: p.dueNow }))
        }
      : null;
    // En attente jusqu'à une date : aucune action ni alerte pour ce dossier pendant la pause.
    const attention = student.onHold ? [] : attentionFor({
      student,
      snoozed,
      paymentBlocked: apps.some((a) => (a.status === "READY_TO_APPLY" && registrationKeys.has(`${a.student_id}:${a.country_id}`)) || (a.status === "ACCEPTED" && !a.visa_status && blockedKeys.has(`${a.student_id}:${a.country_id}`))),
      docs,
      payment,
      stage,
      passportInfo: { status: passportStatus },
      stalledDays: stalled.days || 7,
      targetIntake: row.target_intake || "",
      gender: row.gender || "",
      awaitingRdv: awaitingRdvBy.get(row.id) || null,
      // On n'affiche « valider les documents visa » que s'il existe vraiment un document visa déposé et en attente (statut SUBMITTED).
      awaitingVisaDocs: apps.filter((a) => a.status === "ACCEPTED" && (!a.visa_status || (a.visa_status === "PREPARATION" && !a.visa_docs_validated_at)) && !blockedKeys.has(`${a.student_id}:${a.country_id}`) && submittedVisaKeys.has(`${a.student_id}:${a.country_id}`)),
      registrationChase: apps.filter((a) => a.status === "READY_TO_APPLY" && registrationKeys.has(`${a.student_id}:${a.country_id}`) && paymentChaseDue(a)),
      paymentChase: apps.filter((a) => a.status === "ACCEPTED" && !a.visa_status && blockedKeys.has(`${a.student_id}:${a.country_id}`) && paymentChaseDue(a))
    });
    const nextInterview = apps
      .filter((a) => a.status === "INTERVIEW_SCHEDULED" && a.interview_date && new Date(a.interview_date).getTime() > Date.now() - 2 * 3600 * 1000)
      .sort((a, b) => new Date(a.interview_date) - new Date(b.interview_date))[0];
    return {
      id: row.id,
      prenom: row.prenom,
      nom: row.nom,
      email: row.email,
      phone: row.phone || "",
      city: row.city || "",
      avatarUrl: row.avatar_url || "",
      isActive: row.is_active !== false,
      coverOwnerName: row.cover_owner_name || null,
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
      preferredCountries: row.preferred_countries || [],
      targetField: row.target_field || "",
      targetIntake: row.target_intake || "",
      gender: row.gender || "",
      onboardingCompleted: student.onboardingCompleted,
      stage,
      holdUntil: holdUntil.get(row.id) || null,
      docs,
      passport: { status: passportStatus, expiresOn: expiresOn || "", monthsLeft: parsedExpiry ? passport.monthsLeft(parsedExpiry) : null },
      payment,
      choices: choicesBy.get(row.id) || 0,
      application: latest
        ? { id: latest.id, status: latest.status, visaStatus: latest.visa_status, universityName: latest.university_name, fieldOfStudy: latest.field_of_study || "", countryName: latest.country_name }
        : null,
      nextInterviewAt: nextInterview ? new Date(nextInterview.interview_date).toISOString() : null,
      attention,
      score: attention.reduce((max, item) => Math.max(max, item.weight), 0)
    };
  });

  // Étudiants « sans candidature » : on explique pourquoi (documents manquants, vœu absent…).
  const noApplication = students.filter((s) => s.stage === "no_application");
  if (noApplication.length) {
    const blockers = await applicationBlockers.reasonsForMany(noApplication.map((s) => s.id));
    for (const s of noApplication) s.blockers = blockers.get(s.id) || null;
  }

  students.sort((a, b) => b.score - a.score || `${a.prenom} ${a.nom}`.localeCompare(`${b.prenom} ${b.nom}`));

  const needAttention = students.filter((s) => s.attention.length > 0);
  const stageCounts = {};
  for (const s of students) stageCounts[s.stage] = (stageCounts[s.stage] || 0) + 1;

  return {
    stages: PIPELINE_STAGES,
    intakes: intakes.upcomingIntakes(),
    stageCounts,
    kpis: {
      students: students.length,
      needAttention: needAttention.length,
      docsToReview: students.reduce((sum, s) => sum + s.docs.toReview, 0),
      paymentsLate: students.filter((s) => s.payment?.late).length,
      inProgress: students.filter((s) => s.application && !["completed", "rejected", "visa_rejected"].includes(s.stage)).length,
      visasObtained: students.filter((s) => s.stage === "completed").length
    },
    students
  };
}

module.exports = { getOverview };
