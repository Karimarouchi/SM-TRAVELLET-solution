const fs = require("fs");
const path = require("path");
const users = require("../repositories/userRepository");
const students = require("../repositories/studentRepository");
const sales = require("../repositories/salesRepository");
const settings = require("../repositories/settingsRepository");
const userRoles = require("../repositories/userRoleRepository");
const userPermissions = require("../repositories/userPermissionRepository");
const countryRepo = require("../repositories/countryRepository");
const universityApplications = require("../repositories/universityApplicationRepository");
const whatsapp = require("./whatsappService");
const notificationService = require("./notificationService");
const passport = require("./passport");
const emailService = require("./emailService");
const logger = require("../logger");
const env = require("../config/env");
const { hashPassword } = require("../security/password");
const { formatPgDate } = require("../dto/userDto");

const ASSIGNABLE_ROLES = ["SALES", "ADMIN", "RDV"];

const DOCUMENTS_DIR = path.join(__dirname, "../../uploads/documents");
const AVATARS_DIR = path.join(__dirname, "../../uploads/avatars");

function fail(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function mapStudent(row) {
  return {
    id: row.id,
    prenom: row.prenom,
    nom: row.nom,
    email: row.email,
    dateNaissance: formatPgDate(row.date_naissance),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
    onboardingCompleted: Boolean(row.onboarding_completed),
    onboardingCompletedAt: row.onboarding_completed_at
      ? new Date(row.onboarding_completed_at).toISOString()
      : null,
    assignedSalesId: row.assigned_sales_id || null,
    avatarUrl: row.avatar_url || "",
    residenceCountry: row.residence_country || "",
    targetField: row.target_field || "",
    phone: row.phone || "",
    city: row.city || "",
    governorate: row.governorate || "",
    gender: row.gender || "",
    currentStudyLevel: row.current_study_level || "",
    preferredCountries: row.preferred_countries || [],
    // Ancien étudiant importé (fichier Excel) : son année ; null pour un étudiant de la plateforme.
    importedYear: row.imported_year || null,
    // Le tableau n'affiche que l'état et la date, jamais le numéro.
    passportStatus: passport.passportStatus({ hasPassport: row.has_passport, expiresOn: row.passport_expires_on ? passport.formatExpiry(row.passport_expires_on) : null }),
    passportExpiresOn: passport.formatExpiry(row.passport_expires_on),
    passportMonthsLeft: row.passport_expires_on && passport.parseExpiry(passport.formatExpiry(row.passport_expires_on))
      ? passport.monthsLeft(passport.parseExpiry(passport.formatExpiry(row.passport_expires_on)))
      : null
  };
}

// Étapes détaillées du pipeline, de la moins à la plus avancée. Un étudiant
// peut avoir plusieurs candidatures (une par pays) : on retient celle mise à
// jour le plus récemment pour représenter son avancement global.
const { PIPELINE_STAGES, currentApplication, stageForStudent } = require("./pipelineStage");
const applicationBlockers = require("./applicationBlockersService");

const MONTHS_FR = ["Jan", "Fév", "Mar", "Avr", "Mai", "Jun", "Jul", "Aoû", "Sep", "Oct", "Nov", "Déc"];

// Croissance réelle mois par mois (cumulée), année en cours vs précédente —
// remplace une ancienne version qui générait les valeurs avec Math.random().
function buildMonthlyGrowth(studentsList) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const previousYear = currentYear - 1;
  const monthsToShow = now.getMonth() + 1;
  const dates = studentsList.map((s) => (s.createdAt ? new Date(s.createdAt) : null)).filter(Boolean);

  const result = [];
  for (let m = 0; m < monthsToShow; m++) {
    const current = dates.filter((d) => d.getFullYear() === currentYear && d.getMonth() <= m).length;
    const previous = dates.filter((d) => d.getFullYear() === previousYear && d.getMonth() <= m).length;
    result.push({ month: MONTHS_FR[m], current, previous });
  }
  return result;
}

function periodBounds(period) {
  const now = new Date();
  if (period === "week") {
    const start = new Date(now);
    start.setDate(now.getDate() - 7);
    const prevStart = new Date(start);
    prevStart.setDate(start.getDate() - 7);
    return { start, prevStart, prevEnd: start };
  }
  if (period === "year") {
    const start = new Date(now.getFullYear(), 0, 1);
    const prevStart = new Date(now.getFullYear() - 1, 0, 1);
    return { start, prevStart, prevEnd: start };
  }
  if (period === "month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return { start, prevStart, prevEnd: start };
  }
  return { start: null, prevStart: null, prevEnd: null };
}

function inRange(iso, start, end) {
  if (!iso) return false;
  const date = new Date(iso);
  if (start && date < start) return false;
  if (end && date >= end) return false;
  return true;
}

// Actions réelles à traiter (jamais de simples notifications) : elles restent affichées tant que
// la situation n'est pas résolue ; cliquer ouvre seulement la page où on la traite.
const BLOCKED_PAYMENT_DAYS = 7;
const NO_APPLICATION_DAYS = 14;

async function pushWorkAlerts(alerts, { scopedApplications, scopedIds, importedIds = new Set() }) {
  const paymentService = require("./paymentService");
  const [blockedVisa, blockedReg, stalled] = await Promise.all([
    paymentService.blockedVisaKeys(),
    paymentService.blockedRegistrationKeys(),
    students.findStalledNoApplication()
  ]);

  // Acceptés sans gestionnaire de dossiers.
  const unassigned = scopedApplications.filter((app) => app.status === "ACCEPTED" && !app.assigned_rdv_id && !importedIds.has(app.student_id));
  if (unassigned.length) {
    const oldest = Math.max(...unassigned.map((app) => daysSince(app.decision_at || app.updated_at)));
    alerts.push({
      id: "accepted-without-rdv",
      studentId: null,
      student: `${unassigned.length} dossier(s) accepté(s)`,
      sales: "—",
      problem: "Acceptés sans gestionnaire de dossiers",
      sinceDays: oldest,
      tone: "danger",
      link: "/admin/users?tab=rdv&focus=attribution-visa",
      actionLabel: "Attribuer un gestionnaire"
    });
  }

  // Onboarding terminé, Gestionnaire de dossiers pas encore choisi pour la réunion d'orientation.
  // Sans « Reporter » : l'alerte disparaît seulement quand le choix est fait.
  const awaitingRdv = (await require("../repositories/studentInterviewRepository").listAwaitingRdvChoice()).filter((row) => scopedIds.has(row.student_id));
  if (awaitingRdv.length) {
    const oldest = Math.max(...awaitingRdv.map((row) => daysSince(row.created_at)));
    const names = awaitingRdv.map((row) => `${row.prenom || ""} ${row.nom || ""}`.trim());
    const single = awaitingRdv.length === 1 ? awaitingRdv[0] : null;
    alerts.push({
      id: "choose-rdv",
      studentId: single ? single.student_id : null,
      student: single ? names[0] : `${awaitingRdv.length} étudiant(s) : ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` +${names.length - 3}` : ""}`,
      sales: "—",
      problem: "Gestionnaire de dossiers à choisir (réunion d'orientation)",
      sinceDays: oldest,
      tone: "danger",
      link: single ? `/conseiller/etudiants/${single.student_id}?focus=section%3Achoose-rdv` : "/admin/pipeline/no_application",
      actionLabel: single ? "Choisir le gestionnaire" : "Voir les étudiants"
    });
  }

  // Paiement de la tranche 2 non réglé depuis N jours après l'acceptation.
  const lateVisa = scopedApplications.filter(
    (app) => app.status === "ACCEPTED" && app.visa_status !== "ACCEPTED" && blockedVisa.has(`${app.student_id}:${app.country_id}`) && daysSince(app.decision_at || app.updated_at) >= BLOCKED_PAYMENT_DAYS
  );
  if (lateVisa.length) {
    alerts.push({
      id: "late-visa-payment",
      studentId: null,
      student: `${lateVisa.length} dossier(s)`,
      sales: "—",
      problem: `Paiement tranche 2 non réglé depuis plus de ${BLOCKED_PAYMENT_DAYS} jours`,
      sinceDays: Math.max(...lateVisa.map((app) => daysSince(app.decision_at || app.updated_at))),
      tone: "warning",
      link: "/admin/pipeline/visa_payment_blocked",
      actionLabel: "Voir les dossiers bloqués",
      actionKey: "late-visa-payment",
      signature: lateVisa.length
    });
  }

  // Tranche 1 non réglée alors que le dossier est prêt à être déposé depuis N jours.
  const lateReg = scopedApplications.filter(
    (app) => app.status === "READY_TO_APPLY" && blockedReg.has(`${app.student_id}:${app.country_id}`) && daysSince(app.updated_at) >= BLOCKED_PAYMENT_DAYS
  );
  if (lateReg.length) {
    alerts.push({
      id: "late-registration-payment",
      studentId: null,
      student: `${lateReg.length} dossier(s)`,
      sales: "—",
      problem: `Paiement tranche 1 non réglé depuis plus de ${BLOCKED_PAYMENT_DAYS} jours`,
      sinceDays: Math.max(...lateReg.map((app) => daysSince(app.updated_at))),
      tone: "warning",
      link: "/admin/pipeline/registration_blocked",
      actionLabel: "Voir les dossiers bloqués",
      actionKey: "late-registration-payment",
      signature: lateReg.length
    });
  }

  // Onboarding terminé mais aucune candidature depuis N jours.
  const noApp = stalled.filter((row) => scopedIds.has(row.id) && daysSince(row.onboarding_completed_at) >= NO_APPLICATION_DAYS);
  if (noApp.length) {
    alerts.push({
      id: "no-application",
      studentId: null,
      student: `${noApp.length} étudiant(s)`,
      sales: "—",
      problem: `Aucune candidature depuis plus de ${NO_APPLICATION_DAYS} jours après l'onboarding`,
      sinceDays: Math.max(...noApp.map((row) => daysSince(row.onboarding_completed_at))),
      tone: "warning",
      link: "/admin/pipeline/no_application",
      actionLabel: "Voir les étudiants"
    });
  }

  // Commissions de cycles clos à payer.
  try {
    const due = await require("./commissionPayoutService").listDue();
    const total = Number(due.totals?.due ?? 0);
    if (due.employees.length && total > 0) {
      const oldest = Math.max(...due.employees.map((e) => daysSince(e.oldestAt)));
      alerts.push({
        id: "commissions-due",
        studentId: null,
        student: `${due.employees.length} employé(s)`,
        sales: "—",
        problem: `Commissions à payer : ${Math.round(total).toLocaleString("fr-FR")} DT`,
        sinceDays: oldest,
        tone: "danger",
        link: "/admin/finance?tab=versements",
        actionLabel: "Payer les commissions"
      });
    }
  } catch (err) {
    logger.error("Alerte commissions indisponible", { message: err.message });
  }

  // Réclamations de commission ouvertes.
  try {
    const claims = await require("./commissionClaimService").listAll("OPEN");
    for (const claim of claims) {
      alerts.push({
        id: `claim-${claim.id}`,
        studentId: claim.studentId || null,
        student: claim.studentName || "Réclamation",
        sales: claim.userName || "—",
        problem: `Réclamation de ${claim.userName || "un employé"} à traiter`,
        sinceDays: daysSince(claim.createdAt),
        tone: "warning",
        link: `/admin/finance?tab=commissions&claim=${claim.id}`,
        actionLabel: "Traiter la réclamation"
      });
    }
  } catch (err) {
    logger.error("Alerte réclamations indisponible", { message: err.message });
  }
}


function daysSince(iso) {
  if (!iso) return 0;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
}

function compareLabel(current, previous) {
  const delta = current - previous;
  if (previous === 0 && current === 0) return "Stable";
  if (previous === 0) return `+${current} vs période préc.`;
  const pct = Math.round(((current - previous) / previous) * 1000) / 10;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct} % · ${delta >= 0 ? "+" : ""}${delta}`;
}

async function getBoard() {
  const [salesRows, allStudentsResult, autoAssignSales] = await Promise.all([
    sales.listBoard(),
    students.listAll({ pageSize: 100000 }),
    settings.isAutoAssignEnabled()
  ]);
  const mapped = allStudentsResult.rows.map(mapStudent);
  return {
    autoAssignSales,
    // Les anciens étudiants importés n'ont pas de conseiller : ils ne sont pas à affecter.
    unassigned: mapped.filter((item) => !item.assignedSalesId && !item.importedYear),
    sales: salesRows.map((row) => ({
      id: row.id,
      prenom: row.prenom,
      nom: row.nom,
      email: row.email,
      phone: row.phone || "",
      jobTitle: !row.job_title || String(row.job_title).trim().toLowerCase() === "conseiller" ? "Conseiller(ère) commercial(e)" : row.job_title,
      isActive: row.is_active !== false,
      studentCount: row.student_count,
      students: mapped.filter((item) => item.assignedSalesId === row.id)
    }))
  };
}

async function getDashboard(query = {}, auth = null) {
  const period = ["week", "month", "year", "all"].includes(query.period) ? query.period : "month";
  const salesId = String(query.salesId || "").trim();
  const destination = String(query.destination || "").trim();
  const status = String(query.status || "").trim();
  const { start, prevStart, prevEnd } = periodBounds(period);

  const [board, allRowsResult, visasObtainedMonth, stalledRows, stalledConfig, allApplications] = await Promise.all([
    getBoard(),
    students.listAll({ pageSize: 100000 }),
    universityApplications.countVisaObtainedThisMonth(),
    students.findStalledNoApplication(),
    settings.getStalledAlertConfig(),
    universityApplications.listAllActive()
  ]);
  const stalledDossiersCount = stalledRows.filter((row) => daysSince(row.onboarding_completed_at) >= stalledConfig.days).length;
  const all = allRowsResult.rows.map(mapStudent);
  const salesMap = Object.fromEntries(board.sales.map((item) => [item.id, item]));

  function matches(student) {
    if (salesId && student.assignedSalesId !== salesId) return false;
    if (destination && !(student.preferredCountries || []).includes(destination)) return false;
    if (status === "incomplete" && student.onboardingCompleted) return false;
    if (status === "complete" && !student.onboardingCompleted) return false;
    if (status === "assigned" && !student.assignedSalesId) return false;
    if (status === "unassigned" && student.assignedSalesId) return false;
    return true;
  }

  const scoped = all.filter(matches);
  const inPeriod = scoped.filter((item) => !start || inRange(item.createdAt, start, null));
  const inPrevious = scoped.filter((item) => start && inRange(item.createdAt, prevStart, prevEnd));

  const completed = scoped.filter((item) => item.onboardingCompleted);
  const incomplete = scoped.filter((item) => !item.onboardingCompleted);
  const assigned = scoped.filter((item) => item.assignedSalesId);
  const unassigned = scoped.filter((item) => !item.assignedSalesId);
  const completedUnassigned = completed.filter((item) => !item.assignedSalesId);
  const activeSales = board.sales.filter((item) => item.isActive);

  // Entonnoir de conversion réel : chaque étape est un sous-ensemble de la
  // précédente (candidature ⊆ onboarding terminé ⊆ inscrits), donc les
  // pourcentages affichés sont de vraies proportions, pas des ratios simulés.
  const scopedIds = new Set(scoped.map((item) => item.id));
  const scopedApplications = allApplications.filter((app) => scopedIds.has(app.student_id));
  const withApplicationIds = new Set(scopedApplications.map((app) => app.student_id));
  const acceptedIds = new Set(scopedApplications.filter((app) => app.status === "ACCEPTED").map((app) => app.student_id));
  const visaObtainedIds = new Set(scopedApplications.filter((app) => app.visa_status === "ACCEPTED").map((app) => app.student_id));

  // Chaque étape compte les étudiants qui l'ont ATTEINTE (elle ou une étape
  // plus loin) : un dossier créé par l'équipe peut avoir une candidature sans
  // onboarding terminé, il a pourtant franchi cette étape. Sans ce cumul,
  // l'entonnoir pouvait « remonter » (ex. 7 onboardings puis 9 candidatures).
  const reachedVisa = new Set(visaObtainedIds);
  const reachedAccepted = new Set([...acceptedIds, ...reachedVisa]);
  const reachedApplication = new Set([...withApplicationIds, ...reachedAccepted]);
  const reachedOnboarding = new Set([...completed.map((item) => item.id), ...reachedApplication]);

  const funnel = [
    { key: "inscrits", label: "Inscrits", count: scoped.length },
    { key: "onboarding_complete", label: "Onboarding terminé", count: reachedOnboarding.size },
    { key: "candidature", label: "Candidature déposée", count: reachedApplication.size },
    { key: "accepte", label: "Accepté par une université", count: reachedAccepted.size },
    { key: "visa_obtenu", label: "Visa obtenu", count: reachedVisa.size }
  ];

  const monthlyGrowth = buildMonthlyGrowth(scoped);

  const destSource = period === "all" ? scoped : inPeriod;
  const destCounts = {};
  for (const student of destSource) {
    for (const country of student.preferredCountries || []) {
      destCounts[country] = (destCounts[country] || 0) + 1;
    }
  }
  const destTotal = Object.values(destCounts).reduce((sum, value) => sum + value, 0);
  const destinations = Object.entries(destCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({
      name,
      count,
      percent: destTotal ? Math.round((count / destTotal) * 1000) / 10 : 0
    }));

  // Régions tunisiennes les plus inscrites (top 5) et répartition par genre, sur la même période que les destinations.
  const regionCounts = {};
  const genderCounts = { MALE: 0, FEMALE: 0 };
  for (const student of destSource) {
    if (student.governorate) regionCounts[student.governorate] = (regionCounts[student.governorate] || 0) + 1;
    if (student.gender === "MALE" || student.gender === "FEMALE") genderCounts[student.gender] += 1;
  }
  const regionTotal = Object.values(regionCounts).reduce((sum, value) => sum + value, 0);
  const regions = Object.entries(regionCounts)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr"))
    .slice(0, 5)
    .map(([name, count]) => ({ name, count, percent: regionTotal ? Math.round((count / regionTotal) * 1000) / 10 : 0 }));
  const genderTotal = genderCounts.MALE + genderCounts.FEMALE;
  const genders = [
    { name: "Hommes", count: genderCounts.MALE, percent: genderTotal ? Math.round((genderCounts.MALE / genderTotal) * 1000) / 10 : 0 },
    { name: "Femmes", count: genderCounts.FEMALE, percent: genderTotal ? Math.round((genderCounts.FEMALE / genderTotal) * 1000) / 10 : 0 }
  ].filter((item) => item.count > 0);
  const regionStats = { regions, withRegion: regionTotal, total: destSource.length };
  const genderStats = { genders, withGender: genderTotal, total: destSource.length };

  const alerts = [];
  // Dossiers « En attente » : aucune alerte pendant la pause.
  const onHoldIds = await require("../repositories/studentHoldRepository").activeStudentIds();

  for (const student of all.filter(matches)) {
    if (onHoldIds.has(student.id)) continue;
    if (student.onboardingCompleted && !student.assignedSalesId && !student.importedYear) {
      alerts.push({
        id: `nosales-${student.id}`,
        studentId: student.id,
        student: `${student.prenom} ${student.nom}`,
        sales: "—",
        problem: "Étudiant sans conseiller",
        sinceDays: daysSince(student.onboardingCompletedAt || student.createdAt),
        tone: "danger",
        // Tableau d'affectation (Équipe) : on y donne un conseiller à l'étudiant.
        link: "/admin/users?tab=conseillers&focus=affectation",
        actionLabel: "Affecter un conseiller"
      });
    }
  }
  for (const item of board.sales) {
    if (!item.isActive && item.students.length) {
      alerts.push({
        id: `inactive-${item.id}`,
        studentId: null,
        student: `${item.students.length} étudiant(s)`,
        sales: `${item.prenom} ${item.nom}`,
        problem: "Conseiller inactif avec des dossiers",
        sinceDays: 0,
        tone: "danger",
        // Le bouton « transférer » de sa colonne déplace tout son travail.
        link: "/admin/users?tab=conseillers&focus=affectation",
        actionLabel: "Transférer ses dossiers"
      });
    }
  }
  await pushWorkAlerts(alerts, {
    scopedApplications: scopedApplications.filter((app) => !onHoldIds.has(app.student_id)),
    scopedIds: new Set([...scopedIds].filter((id) => !onHoldIds.has(id))),
    importedIds: new Set(all.filter((student) => student.importedYear).map((student) => student.id))
  });
  alerts.sort((a, b) => b.sinceDays - a.sinceDays);
  // Entretien université / rendez-vous visa à J-15 et dossier visa non déposé : en tête, avec « Reporter » / « Terminer » propres à chaque utilisateur.
  let finalAlerts = alerts;
  if (auth?.sub) {
    const priority = require("./priorityActionService");
    const dossierAlerts = (await priority.itemsForUser(auth, { role: "ADMIN" })).map((item) => ({
      id: item.key, studentId: item.studentId, student: item.student, sales: "—", problem: item.problem,
      sinceDays: item.sinceDays ?? item.daysLeft, tone: item.tone, link: item.link, actionLabel: item.actionLabel, actionKey: item.key, countdown: item.daysLeft ?? null
    }));
    finalAlerts = [...dossierAlerts, ...(await priority.filterGrouped(auth.sub, alerts))];
  }
  // Dossier accepté sans gestionnaire : personne ne le suit. Toujours en tête,
  // pour ne jamais être coupé par la limite d'affichage.
  // Même chose pour le Gestionnaire à choisir après l'onboarding (juste derrière).
  const pinned = ["accepted-without-rdv", "choose-rdv"].map((id) => finalAlerts.find((alert) => alert.id === id)).filter(Boolean);
  if (pinned.length) finalAlerts = [...pinned, ...finalAlerts.filter((alert) => !pinned.includes(alert))];

  const salesPerformance = board.sales
    .map((item) => {
      const mine = scoped.filter((student) => student.assignedSalesId === item.id);
      const mineCompleted = mine.filter((student) => student.onboardingCompleted).length;
      return {
        id: item.id,
        prenom: item.prenom,
        nom: item.nom,
        email: item.email,
        phone: item.phone,
        isActive: item.isActive,
        students: mine.length,
        completed: mineCompleted,
        share: scoped.length ? Math.round((mine.length / scoped.length) * 1000) / 10 : 0
      };
    })
    .sort((a, b) => b.completed - a.completed || b.students - a.students);

  // Équipe RDV : même principe que salesPerformance, mais sur les dossiers
  // visa qui leur sont attribués (deux équipes distinctes, classées
  // séparément — un RDV n'est jamais comparé à un sales).
  const rdvUsersRows = await userRoles.listUsersWithRole("RDV");
  const rdvAppsById = {};
  for (const app of allApplications) {
    if (!app.assigned_rdv_id) continue;
    (rdvAppsById[app.assigned_rdv_id] ||= []).push(app);
  }
  const totalRdvDossiers = Object.values(rdvAppsById).reduce((sum, apps) => sum + apps.length, 0);
  const rdvPerformance = rdvUsersRows
    .map((item) => {
      const apps = rdvAppsById[item.id] || [];
      const completed = apps.filter((app) => app.visa_status === "ACCEPTED").length;
      return {
        id: item.id,
        prenom: item.prenom,
        nom: item.nom,
        email: item.email,
        isActive: item.is_active !== false,
        students: apps.length,
        completed,
        share: totalRdvDossiers ? Math.round((apps.length / totalRdvDossiers) * 1000) / 10 : 0
      };
    })
    .sort((a, b) => b.completed - a.completed || b.students - a.students);

  return {
    filters: {
      period,
      salesId: salesId || "",
      destination: destination || "",
      status: status || "",
      destinations: [...new Set(all.flatMap((item) => item.preferredCountries || []))].sort(),
      sales: board.sales.map((item) => ({ id: item.id, prenom: item.prenom, nom: item.nom, isActive: item.isActive }))
    },
    kpis: {
      students: { value: scoped.length, hint: `${inPeriod.length} créé${inPeriod.length > 1 ? "s" : ""} sur la période` },
      completed: { value: completed.length, hint: `${scoped.length ? Math.round((completed.length / scoped.length) * 100) : 0} % des étudiants` },
      newcomers: { value: inPeriod.length, hint: compareLabel(inPeriod.length, inPrevious.length) },
      incomplete: { value: incomplete.length, hint: incomplete.length ? "Dossiers à relancer" : "Aucun dossier en attente" },
      activeSales: { value: activeSales.length, hint: `${board.sales.length} compte${board.sales.length > 1 ? "s" : ""} au total` },
      unassigned: { value: completedUnassigned.length, hint: `${unassigned.length} sans affectation au total` },
      visasObtainedMonth: { value: visasObtainedMonth, hint: "Visas obtenus ce mois-ci" },
      stalledDossiers: {
        value: stalledDossiersCount,
        hint: stalledDossiersCount
          ? `Sans candidature depuis plus de ${stalledConfig.days} j`
          : "Aucun dossier bloqué"
      }
    },
    pipeline: [
      { key: "inscrit", label: "Inscrits", count: scoped.length },
      { key: "incomplete", label: "Onboarding en cours", count: incomplete.length },
      { key: "complete", label: "Dossiers complets", count: completed.length },
      { key: "assigned", label: "Affectés à un conseiller", count: assigned.length },
      { key: "unassigned", label: "Non affectés", count: unassigned.length }
    ],
    funnel,
    monthlyGrowth,
    alerts: finalAlerts.slice(0, 12),
    destinations,
    regionStats,
    genderStats,
    salesPerformance,
    rdvPerformance,
    autoAssignSales: board.autoAssignSales
  };
}

async function getStudentsOverview() {
  const [rows, applications, blockedKeys, registrationKeys, plans] = await Promise.all([
    students.listAllOverview(),
    universityApplications.listAllActive(),
    require("./paymentService").blockedVisaKeys(),
    require("./paymentService").blockedRegistrationKeys(),
    require("../repositories/paymentRepository").listPlans()
  ]);
  const inTranslation = await require("../repositories/translationRepository").studentsWithPending(rows.map((r) => r.id));
  const holdUntil = await require("../repositories/studentHoldRepository").activeUntilByStudent();

  // Paiement d'un étudiant = son plan le plus avancé : « full » (tout réglé), « tranche1 » (tranche 1 réglée), sinon « none ».
  const paymentByStudent = new Map();
  const rank = { none: 0, tranche1: 1, full: 2 };
  for (const plan of plans) {
    const paid = (due, amount) => Math.round(Number(amount || 0) * 100) >= Math.round(Number(due || 0) * 100);
    const t1 = paid(plan.tranche1_due, plan.paid1);
    const state = t1 && paid(plan.tranche2_due, plan.paid2) ? "full" : t1 ? "tranche1" : "none";
    if (rank[state] >= rank[paymentByStudent.get(plan.student_id) || "none"]) paymentByStudent.set(plan.student_id, state);
  }

  const appsByStudent = new Map();
  for (const app of applications) {
    const list = appsByStudent.get(app.student_id) || [];
    list.push(app);
    appsByStudent.set(app.student_id, list);
  }

  const overview = rows.map((row) => {
    const apps = appsByStudent.get(row.id) || [];
    const latestApp = currentApplication(apps); // listAllActive est déjà trié par updated_at DESC
    const student = mapStudent(row);
    return {
      ...student,
      isActive: row.is_active !== false,
      dossierStage: row.dossier_stage || "DOCUMENTS",
      paymentStatus: student.importedYear ? "imported" : paymentByStudent.get(row.id) || "none",
      // Ancien étudiant importé : date de naissance inconnue (pas comptée dans les âges), pas de paiement à suivre.
      birthDate: student.importedYear ? "" : student.dateNaissance,
      targetIntake: row.target_intake || "",
      assignedSalesName: row.sales_prenom ? `${row.sales_prenom} ${row.sales_nom}` : null,
      stage: stageForStudent({ ...student, onHold: holdUntil.has(row.id) }, apps, blockedKeys, registrationKeys, inTranslation.has(row.id)),
      holdUntil: holdUntil.get(row.id) || null,
      applications: apps.map((app) => ({
        id: app.id,
        countryName: app.country_name,
        universityName: app.university_name,
        status: app.status,
        visaStatus: app.visa_status,
        rdvName: app.rdv_name || null,
        rdvId: app.assigned_rdv_id || null,
        countryId: app.country_id,
        universityId: app.university_id,
        conventionnee: Boolean(app.conventionnee),
        updatedAt: app.updated_at ? new Date(app.updated_at).toISOString() : null
      }))
    };
  });

  // Étudiants « sans candidature » : on explique pourquoi (documents manquants, vœu absent…).
  const noApplication = overview.filter((s) => s.stage === "no_application");
  if (noApplication.length) {
    const blockers = await applicationBlockers.reasonsForMany(noApplication.map((s) => s.id));
    for (const s of noApplication) s.blockers = blockers.get(s.id) || null;
  }

  return { stages: PIPELINE_STAGES, intakes: require("./intakes").upcomingIntakes(), students: overview };
}

async function setStudentActive(studentId, isActive) {
  const user = await users.findById(studentId);
  if (!user || user.role !== "STUDENT") {
    throw fail("Étudiant introuvable.", 404);
  }
  const updated = await users.setActive(studentId, isActive);
  return { id: updated.id, isActive: updated.is_active !== false };
}

async function getSettings() {
  const [autoAssignSales, stalledAlert, emailSender, workHours, whatsappAutoReply, whatsappWelcome, staff, pauses, quickReplies, invoiceCounter, invoiceVatRate, invoiceStampDuty] = await Promise.all([
    settings.isAutoAssignEnabled(),
    settings.getStalledAlertConfig(),
    settings.getEmailSenderConfig(),
    settings.getWorkHoursConfig(),
    settings.getWhatsAppAutoReply(),
    settings.getWhatsAppWelcome(),
    require("../repositories/performanceRepository").listStaff(),
    settings.getSalesPauses(),
    settings.getWhatsAppQuickReplies(),
    require("./invoiceService").getInvoiceCounter(),
    require("./invoiceService").getVatRate(),
    require("./invoiceService").getStampDuty()
  ]);
  return {
    autoAssignSales,
    stalledAlertDays: stalledAlert.days,
    stalledAlertFrequency: stalledAlert.frequency,
    stalledAlertEmail: stalledAlert.email,
    emailFromName: emailSender.fromName,
    emailFromAddress: emailSender.fromAddress,
    emailHasAppPassword: emailSender.hasAppPassword,
    emailSmtpHost: emailSender.smtpHost,
    emailSmtpPort: emailSender.smtpPort,
    workDays: String(workHours.days).split(",").map((d) => parseInt(d, 10)).filter((d) => d >= 1 && d <= 7),
    workStart: workHours.start,
    workEnd: workHours.end,
    workTimezone: workHours.timezone,
    whatsappAutoReplyEnabled: whatsappAutoReply.enabled,
    whatsappAutoReplyText: whatsappAutoReply.text,
    whatsappWelcomeEnabled: whatsappWelcome.enabled,
    whatsappWelcomeText: whatsappWelcome.text,
    whatsappQuickReplies: quickReplies,
    invoiceYear: invoiceCounter.year,
    invoiceLastNumber: invoiceCounter.lastNumber,
    invoiceVatRate,
    invoiceStampDuty,
    salesPauses: staff
      .filter((person) => person.is_active && (person.role === "SALES" || (person.extra_roles || []).includes("SALES")))
      .map((person) => ({ userId: person.id, prenom: person.prenom, nom: person.nom, start: pauses[person.id]?.start || "", end: pauses[person.id]?.end || "" }))
  };
}

async function updateSettings(body) {
  // Les réglages de l'alerte "dossier bloqué" ne sont touchés que si l'appel
  // les fournit explicitement — sinon un simple toggle de l'affectation auto
  // (qui n'envoie que autoAssignSales) échouerait faute de seuil/fréquence.
  const touchesStalledAlert =
    body.stalledAlertDays !== undefined || body.stalledAlertFrequency !== undefined || body.stalledAlertEmail !== undefined;

  if (touchesStalledAlert) {
    const current = await settings.getStalledAlertConfig();

    const days = body.stalledAlertDays !== undefined ? parseInt(body.stalledAlertDays, 10) : current.days;
    if (!Number.isInteger(days) || days < 1) throw fail("Le seuil de jours doit être un entier positif.", 400);

    const frequency = body.stalledAlertFrequency !== undefined ? String(body.stalledAlertFrequency) : current.frequency;
    if (!settings.STALLED_ALERT_FREQUENCIES.includes(frequency)) {
      throw fail("Fréquence de rappel invalide.", 400);
    }

    const email = body.stalledAlertEmail !== undefined ? String(body.stalledAlertEmail).trim() : current.email;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw fail("Adresse email invalide.", 400);
    }

    await settings.setStalledAlertConfig({ days, frequency, email });
  }

  const touchesEmailSender =
    body.emailFromName !== undefined ||
    body.emailFromAddress !== undefined ||
    body.emailAppPassword !== undefined ||
    body.emailSmtpHost !== undefined ||
    body.emailSmtpPort !== undefined;
  if (touchesEmailSender) {
    const current = await settings.getEmailSenderConfig();
    const fromName = body.emailFromName !== undefined ? String(body.emailFromName).trim() : current.fromName;
    const fromAddress = body.emailFromAddress !== undefined ? String(body.emailFromAddress).trim() : current.fromAddress;
    if (fromAddress && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromAddress)) {
      throw fail("Adresse email d'expédition invalide.", 400);
    }
    // Un mot de passe vide dans le formulaire signifie "je ne le change pas",
    // pas "je le supprime" — setEmailSenderConfig ignore déjà les valeurs
    // vides pour ce champ.
    const appPassword = body.emailAppPassword !== undefined ? String(body.emailAppPassword) : undefined;

    const smtpHost = body.emailSmtpHost !== undefined ? String(body.emailSmtpHost).trim().toLowerCase() : undefined;
    if (smtpHost !== undefined && smtpHost && !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(smtpHost)) {
      throw fail("Serveur d'envoi invalide.", 400);
    }
    const smtpPort = body.emailSmtpPort !== undefined && body.emailSmtpPort !== "" && body.emailSmtpPort !== null
      ? parseInt(body.emailSmtpPort, 10)
      : body.emailSmtpPort === undefined ? undefined : null;
    if (smtpPort && (!Number.isInteger(smtpPort) || ![465, 587].includes(smtpPort))) {
      throw fail("Port invalide : utilisez 465 (SSL) ou 587.", 400);
    }

    // On teste la connexion AVANT d'enregistrer : un mauvais couple
    // adresse / serveur / mot de passe casserait tous les emails de la
    // plateforme (vérification de compte, entretiens, alertes) sans qu'on
    // s'en aperçoive.
    const secrets = await settings.getEmailSenderSecrets();
    const effective = {
      host: (smtpHost !== undefined ? smtpHost : secrets.smtpHost) || emailService.guessSmtpHost(fromAddress) || env.smtp.host,
      port: (smtpPort !== undefined ? smtpPort : secrets.smtpPort) || env.smtp.port,
      user: fromAddress || env.smtp.user,
      pass: appPassword || secrets.appPassword || env.smtp.pass
    };
    const problem = await emailService.verifySmtp(effective);
    if (problem) throw fail(`Rien n'a été enregistré. ${problem}`, 400);

    await settings.setEmailSenderConfig({ fromName, fromAddress, appPassword, smtpHost, smtpPort });
  }

  if (body.whatsappAutoReplyEnabled !== undefined || body.whatsappAutoReplyText !== undefined) {
    const text = body.whatsappAutoReplyText !== undefined ? String(body.whatsappAutoReplyText).trim() : undefined;
    if (text !== undefined && !text) throw fail("Le message de réponse automatique ne peut pas être vide.", 400);
    if (text !== undefined && text.length > 1000) throw fail("Le message de réponse automatique est trop long (1000 caractères maximum).", 400);
    await settings.setWhatsAppAutoReply({
      enabled: body.whatsappAutoReplyEnabled !== undefined ? Boolean(body.whatsappAutoReplyEnabled) : undefined,
      text
    });
  }

  if (body.whatsappWelcomeEnabled !== undefined || body.whatsappWelcomeText !== undefined) {
    const text = body.whatsappWelcomeText !== undefined ? String(body.whatsappWelcomeText).trim() : undefined;
    if (text !== undefined && !text) throw fail("Le message de bienvenue ne peut pas être vide.", 400);
    if (text !== undefined && text.length > 1000) throw fail("Le message de bienvenue est trop long (1000 caractères maximum).", 400);
    await settings.setWhatsAppWelcome({
      enabled: body.whatsappWelcomeEnabled !== undefined ? Boolean(body.whatsappWelcomeEnabled) : undefined,
      text
    });
  }

  const touchesWorkHours =
    body.workDays !== undefined ||
    body.workStart !== undefined ||
    body.workEnd !== undefined ||
    body.workTimezone !== undefined ||
    body.workHalfwayMinutes !== undefined;
  if (touchesWorkHours) {
    const current = await settings.getWorkHoursConfig();
    let days = current.days;
    if (body.workDays !== undefined) {
      const parsed = (Array.isArray(body.workDays) ? body.workDays : String(body.workDays).split(","))
        .map((d) => parseInt(d, 10))
        .filter((d) => settings.WEEKDAY_IDS.includes(d));
      if (!parsed.length) throw fail("Choisissez au moins un jour ouvré.", 400);
      days = [...new Set(parsed)].sort((a, b) => a - b).join(",");
    }
    const hm = (value, fallback) => {
      const raw = value !== undefined ? String(value).trim() : fallback;
      if (!/^\d{1,2}:\d{2}$/.test(raw)) throw fail("Les horaires doivent être au format HH:MM.", 400);
      return raw.length === 4 ? `0${raw}` : raw;
    };
    const start = hm(body.workStart, current.start);
    const end = hm(body.workEnd, current.end);
    const timezone = body.workTimezone !== undefined ? String(body.workTimezone).trim() || "Africa/Tunis" : current.timezone;
    await settings.setWorkHoursConfig({ days, start, end, timezone });
  }

  if (body.invoiceLastNumber !== undefined) await require("./invoiceService").setInvoiceCounter(body.invoiceLastNumber);
  if (body.invoiceVatRate !== undefined) await require("./invoiceService").setVatRate(body.invoiceVatRate);
  if (body.invoiceStampDuty !== undefined) await require("./invoiceService").setStampDuty(body.invoiceStampDuty);

  if (body.whatsappQuickReplies !== undefined) {
    if (!Array.isArray(body.whatsappQuickReplies) || body.whatsappQuickReplies.length > 100) throw fail("Réponses rapides invalides (100 maximum).", 400);
    const seen = new Set();
    const rows = body.whatsappQuickReplies.map((row) => {
      const shortcut = String(row?.shortcut || "").trim().replace(/^\//, "").toLowerCase();
      const text = String(row?.text || "").trim();
      if (!/^[a-z0-9_-]{1,30}$/.test(shortcut)) throw fail("Un raccourci contient seulement des lettres sans accent, des chiffres, - ou _ (30 caractères maximum).", 400);
      if (!text || text.length > 4096) throw fail(`Le texte de /${shortcut} est vide ou trop long.`, 400);
      if (seen.has(shortcut)) throw fail(`Le raccourci /${shortcut} existe deux fois.`, 400);
      seen.add(shortcut);
      return { shortcut, text };
    });
    await settings.setWhatsAppQuickReplies(rows);
  }

  if (body.salesPauses !== undefined) {
    if (!Array.isArray(body.salesPauses)) throw fail("Pauses invalides.", 400);
    const pauses = {};
    for (const row of body.salesPauses) {
      const start = String(row?.start || "").trim();
      const end = String(row?.end || "").trim();
      if (!start && !end) continue;
      if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) throw fail("Indiquez le début et la fin de chaque pause.", 400);
      if (start >= end) throw fail("La fin de la pause doit être après son début.", 400);
      pauses[String(row.userId)] = { start, end };
    }
    await settings.setSalesPauses(pauses);
  }

  return getSettings();
}

async function createSales(body) {
  const prenom = String(body.prenom || "").trim();
  const nom = String(body.nom || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const phone = String(body.phone || "").trim();

  if (prenom.length < 2) throw Object.assign(new Error("Le prénom est obligatoire."), { status: 400 });
  if (nom.length < 2) throw Object.assign(new Error("Le nom est obligatoire."), { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw Object.assign(new Error("Adresse email invalide."), { status: 400 });
  }
  if (password.length < 8) throw Object.assign(new Error("Le mot de passe doit contenir au moins 8 caractères."), { status: 400 });
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) {
    throw Object.assign(new Error("Le téléphone doit contenir entre 8 et 15 chiffres."), { status: 400 });
  }
  if (await users.findByEmail(email)) {
    throw Object.assign(new Error("Un compte existe déjà avec cet email."), { status: 409 });
  }

  const { salt, hash } = hashPassword(password);
  const user = await users.createUser({
    prenom,
    nom,
    email,
    dateNaissance: "1990-01-01",
    salt,
    hash,
    role: "SALES"
  });
  await sales.updatePhone(user.id, phone);
  await whatsapp.distributeOrphans();
  return {
    id: user.id,
    prenom: user.prenom,
    nom: user.nom,
    email: user.email,
    phone,
    isActive: true,
    role: "SALES"
  };
}

async function setSalesActive(salesId, isActive) {
  const user = await users.findById(salesId);
  if (!user || user.role !== "SALES") {
    throw Object.assign(new Error("Conseiller introuvable."), { status: 404 });
  }
  const updated = await users.setActive(salesId, isActive);
  if (isActive) {
    await whatsapp.distributeOrphans();
  } else {
    await whatsapp.onSalesDeactivated(salesId);
  }
  return { id: updated.id, isActive: updated.is_active !== false };
}

// Remplace un conseiller : ses étudiants en cours sont transférés à un autre
// sales, puis son compte est bloqué. Pas de suppression réelle — l'historique
// (commissions, conversations) reste intact, comme choisi pour éviter toute
// perte de données irréversible.
async function transferAndBlockSales(fromSalesId, toSalesId) {
  const from = await users.findById(fromSalesId);
  if (!from || from.role !== "SALES") throw fail("Conseiller introuvable.", 404);

  if (fromSalesId === toSalesId) throw fail("Choisissez un autre conseiller pour le transfert.", 400);

  const to = await users.findById(toSalesId);
  if (!to || to.role !== "SALES") throw fail("Conseiller de destination introuvable.", 404);
  if (to.is_active === false) throw fail("Le conseiller de destination doit être actif.", 400);

  const transferred = await students.reassignAllFromSales(fromSalesId, toSalesId);
  await whatsapp.onSalesTransferred(fromSalesId, toSalesId);
  if (transferred > 0) {
    await notificationService.notify(toSalesId, {
      type: "STUDENT_ASSIGNED",
      title: `${transferred} étudiant${transferred > 1 ? "s" : ""} transféré${transferred > 1 ? "s" : ""}`,
      body: `Les étudiants de ${from.prenom} ${from.nom} vous ont été transférés.`,
      link: "/conseiller"
    });
  }
  const updated = await users.setActive(fromSalesId, false);
  return { id: updated.id, isActive: updated.is_active !== false, transferred };
}

// Suppression DÉFINITIVE, réservée aux comptes créés par erreur et jamais
// utilisés : refusée dès qu'il existe la moindre donnée liée (étudiant,
// candidature, commission, conversation), auquel cas il faut passer par
// "Transférer + Bloquer" pour ne perdre aucun historique réel.
async function deleteSales(salesId) {
  const user = await users.findById(salesId);
  if (!user || user.role !== "SALES") throw fail("Conseiller introuvable.", 404);

  const linked = await users.countSalesLinkedData(salesId);
  const total = linked.students + linked.applications + linked.commissions + linked.conversations;
  if (total > 0) {
    throw fail(
      "Ce compte a des données associées (étudiants, candidatures, commissions ou conversations WhatsApp) : utilisez \"Transférer + Bloquer\" plutôt que de le supprimer.",
      409
    );
  }

  await users.deleteById(salesId);
  return { id: salesId };
}

// ── Suppression d'un étudiant ─────────────────────────────────────────────
// Suppression DÉFINITIVE (compte, profil, documents, candidatures, historique,
// notifications) pour nettoyer un compte de test ou créé par erreur, ou pour
// effacer les données d'une personne qui le demande. Une seule limite : un
// étudiant pour qui une commission a été gagnée ne se supprime pas (les gains
// des conseillers / RDV partiraient avec lui) : on le bloque à la place.
async function loadDeletableStudent(studentId) {
  if (!/^[0-9a-f-]{36}$/i.test(String(studentId))) throw fail("Étudiant introuvable.", 404);
  const user = await users.findById(studentId);
  if (!user || user.role !== "STUDENT") throw fail("Étudiant introuvable.", 404);
  return user;
}

async function getStudentDeletionPreview(studentId) {
  const user = await loadDeletableStudent(studentId);
  const linked = await users.countStudentLinkedData(studentId);
  return {
    id: user.id,
    name: `${user.prenom} ${user.nom}`.trim(),
    email: user.email,
    ...linked,
    // Bloque la suppression : l'interface propose « Bloquer » à la place.
    canDelete: linked.commissions === 0
  };
}

function removeFileQuietly(filePath) {
  try {
    fs.unlinkSync(filePath);
  } catch (error) {
    if (error.code !== "ENOENT") logger.warn("Suppression d'un fichier d'étudiant impossible", { file: path.basename(filePath), message: error.message });
  }
}

async function deleteStudent(adminId, studentId) {
  const user = await loadDeletableStudent(studentId);
  const linked = await users.countStudentLinkedData(studentId);
  if (linked.commissions > 0) {
    throw fail(
      `Cet étudiant a généré ${linked.commissions} commission${linked.commissions > 1 ? "s" : ""} pour des conseillers ou des Gestionnaires de dossiers : le supprimer effacerait ces gains. Bloquez son compte à la place.`,
      409
    );
  }

  // Liste des fichiers AVANT la suppression : après, les lignes n'existent plus.
  const files = await users.listStudentFiles(studentId);
  await users.deleteStudentById(studentId);

  for (const stored of files.documents) removeFileQuietly(path.join(DOCUMENTS_DIR, path.basename(stored)));
  if (files.avatarUrl.startsWith("/uploads/avatars/")) {
    removeFileQuietly(path.join(AVATARS_DIR, path.basename(files.avatarUrl.split("?")[0])));
  }

  // Trace d'audit : qui a supprimé quel compte, sans conserver de données personnelles.
  logger.info("Étudiant supprimé", { adminId, studentId, documents: linked.documents, applications: linked.applications });
  return { id: studentId };
}

async function createRdv(body) {
  const prenom = String(body.prenom || "").trim();
  const nom = String(body.nom || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");

  if (prenom.length < 2) throw fail("Le prénom est obligatoire.", 400);
  if (nom.length < 2) throw fail("Le nom est obligatoire.", 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail("Adresse email invalide.", 400);
  if (password.length < 8) throw fail("Le mot de passe doit contenir au moins 8 caractères.", 400);
  if (await users.findByEmail(email)) throw fail("Un compte existe déjà avec cet email.", 409);

  const { salt, hash } = hashPassword(password);
  const user = await users.createUser({
    prenom,
    nom,
    email,
    dateNaissance: "1990-01-01",
    salt,
    hash,
    role: "RDV"
  });
  return { id: user.id, prenom: user.prenom, nom: user.nom, email: user.email, isActive: true, role: "RDV" };
}

async function setUserPermissions(userId, permissions) {
  const user = await users.findById(userId);
  if (!user) throw fail("Utilisateur introuvable.", 404);
  const requested = Array.isArray(permissions) ? permissions.filter((p) => userPermissions.PERMISSIONS.includes(p)) : [];
  await userPermissions.setForUser(userId, requested);
  return { id: user.id, permissions: requested };
}

async function getUserAccess(userId) {
  const user = await users.findById(userId);
  if (!user) throw fail("Utilisateur introuvable.", 404);
  const roles = await userRoles.getEffectiveRoles(user);
  const permissions = await userPermissions.listForUser(userId);
  return { id: user.id, baseRole: user.role, roles, permissions, email: user.email, accountEditable: STAFF_ACCOUNT_ROLES.includes(user.role) };
}

// L'admin gère le compte de connexion des conseillers et des gestionnaires de dossiers.
// Un compte admin se modifie seulement par son titulaire, depuis « Mon compte ».
const STAFF_ACCOUNT_ROLES = ["SALES", "RDV"];

async function staffAccount(userId) {
  const user = await users.findById(userId);
  if (!user) throw fail("Utilisateur introuvable.", 404);
  if (!STAFF_ACCOUNT_ROLES.includes(user.role)) throw fail("Seuls les comptes des conseillers et des gestionnaires de dossiers se modifient ici.", 403);
  return user;
}

async function updateStaffAccount(auth, userId, body) {
  const user = await staffAccount(userId);
  const authService = require("./authService");
  if (body.email !== undefined) {
    const email = await authService.assertFreeEmail(user.id, body.email);
    await users.updateEmail(user.id, email);
  }
  if (body.password !== undefined) {
    const password = String(body.password || "");
    if (password.length < 8) throw fail("Le mot de passe doit contenir au moins 8 caractères.", 400);
    const { salt, hash } = require("../security/password").hashPassword(password);
    await users.updatePassword(user.id, salt, hash);
    await users.setMustChangePassword(user.id, true);
  }
  require("../logger").info("Compte de connexion modifié par l'admin", { by: auth.sub, userId: user.id, email: body.email !== undefined, password: body.password !== undefined });
  return getUserAccess(user.id);
}

// Même e-mail que « Mot de passe oublié » : l'employé choisit lui-même son nouveau mot de passe.
async function sendStaffPasswordReset(userId) {
  const user = await staffAccount(userId);
  await require("./authService").forgotPassword(user.email);
  return { ok: true, email: user.email };
}

// « Se connecter en tant que » : l'admin ouvre le compte d'un conseiller ou d'un gestionnaire sans
// connaître son mot de passe (stocké haché, donc jamais lisible). Session de 2 h, tracée dans les logs.
async function impersonateStaff(auth, userId) {
  const user = await staffAccount(userId);
  logger.warn("Admin connecté en tant qu'employé", { adminId: auth.sub, userId: user.id });
  return require("./authService").buildSession(user, { impersonatedBy: auth.sub });
}

async function setUserRoles(userId, roles) {
  const user = await users.findById(userId);
  if (!user) throw fail("Utilisateur introuvable.", 404);

  const requested = Array.isArray(roles) ? roles.filter((r) => ASSIGNABLE_ROLES.includes(r)) : [];
  if (requested.some((r) => !ASSIGNABLE_ROLES.includes(r))) {
    throw fail("Rôle invalide.", 400);
  }
  // On ne stocke que les rôles ADDITIONNELS (différents du rôle de base) :
  // le rôle de base reste géré ailleurs (création de compte), user_roles ne
  // porte que ce qui s'ajoute par-dessus.
  const additional = requested.filter((r) => r !== user.role);
  await userRoles.setAdditionalRoles(userId, additional);
  const effective = await userRoles.getEffectiveRoles(user);
  return { id: user.id, baseRole: user.role, roles: effective };
}

// Candidatures acceptées mais sans RDV assigné — le "non attribués" du
// tableau de glisser-déposer des dossiers visa (même logique que l'alerte
// "dossier bloqué" du dashboard).
async function listUnassignedVisaApplications() {
  const rows = await universityApplications.findAcceptedWithoutRdv();
  return rows.map((app) => ({
    id: app.id,
    studentId: app.student_id,
    studentName: `${app.student_prenom} ${app.student_nom}`.trim(),
    countryName: app.country_name,
    universityName: app.university_name,
    decisionAt: app.decision_at ? new Date(app.decision_at).toISOString() : null
  }));
}

async function listRdv() {
  const rows = await userRoles.listUsersWithRole("RDV");
  return rows.map((r) => ({ id: r.id, prenom: r.prenom, nom: r.nom, email: r.email, isActive: r.is_active !== false }));
}

async function listRdvAssignments() {
  const rows = await userRoles.listAllRdvAssignments();
  return rows.map((r) => ({ rdvUserId: r.rdv_user_id, countryId: r.country_id, rdvName: `${r.prenom} ${r.nom}`.trim(), countryName: r.country_name }));
}

async function listRdvStudents(rdvUserId) {
  const user = await users.findById(rdvUserId);
  if (!user) throw fail("Utilisateur introuvable.", 404);
  const rows = await universityApplications.listForRdv(rdvUserId);
  return rows.map((r) => ({
    id: r.id,
    studentId: r.student_id,
    studentName: `${r.student_prenom} ${r.student_nom}`.trim(),
    studentEmail: r.student_email,
    countryId: r.country_id,
    countryName: r.country_name,
    universityId: r.university_id,
    universityName: r.university_name,
    programmeTitle: r.programme_title,
    status: r.status,
    visaStatus: r.visa_status || null,
    updatedAt: r.updated_at
  }));
}

// Étudiants suivis par le Gestionnaire uniquement via l'entretien d'orientation
// (colonne « Affectation » : même total que sa pipeline).
async function listRdvOrientations(rdvUserId) {
  const user = await users.findById(rdvUserId);
  if (!user) throw fail("Utilisateur introuvable.", 404);
  const rows = await require("./rdvPipelineService").orientationOnly(rdvUserId);
  return rows.map((r) => ({
    id: r.id,
    studentId: r.student_id,
    studentName: `${r.prenom} ${r.nom}`.trim(),
    studentEmail: r.email,
    countryId: r.country_id,
    countryName: r.country_name,
    status: r.status === "COMPLETED" ? "ORIENTATION_DONE" : "ORIENTATION"
  }));
}

async function setRdvCountries(rdvUserId, countryIds) {
  const user = await users.findById(rdvUserId);
  if (!user) throw fail("Utilisateur introuvable.", 404);
  const effective = await userRoles.getEffectiveRoles(user);
  if (!effective.includes("RDV")) throw fail("Cet utilisateur n'a pas le rôle Gestionnaire de dossiers.", 400);

  const ids = Array.isArray(countryIds) ? countryIds : [];
  for (const id of ids) {
    if (!(await countryRepo.findById(id))) throw fail("Pays introuvable.", 404);
  }
  await userRoles.setRdvCountries(rdvUserId, ids);
  return { rdvUserId, countryIds: ids };
}

module.exports = { updateStaffAccount, impersonateStaff, sendStaffPasswordReset, getBoard, getDashboard, getStudentsOverview, setStudentActive, getSettings, updateSettings, createSales, setSalesActive, transferAndBlockSales, deleteSales, getStudentDeletionPreview, deleteStudent, getUserAccess, setUserRoles, setUserPermissions, createRdv, listRdv, listRdvAssignments, listRdvStudents, listRdvOrientations, setRdvCountries, listUnassignedVisaApplications };
