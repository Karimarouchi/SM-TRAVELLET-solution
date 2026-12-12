const holdRepo = require("../repositories/studentHoldRepository");
const studentRepo = require("../repositories/studentRepository");
const userRepo = require("../repositories/userRepository");
const notificationService = require("./notificationService");
const { authRoles } = require("../security/rbac");
const { canViewStudent } = require("../security/studentView");
const { query } = require("../../db");
const logger = require("../logger");

// « En attente » : tout le dossier d'un étudiant est en pause jusqu'à une date (ex. accepté, visa dans 4 mois).
// Pendant la pause : étape « En attente » dans tous les pipelines, plus d'actions ni d'alertes pour lui.
// À la date : il revient tout seul à son étape ; admin, conseiller, gestionnaire(s) et étudiant sont prévenus.
// Le conseiller (ses étudiants), le Gestionnaire de dossiers (ceux qu'il suit) et l'admin peuvent le faire.

const MAX_MONTHS = 24;

function fail(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function frDay(ymd) {
  return new Date(`${ymd}T12:00:00`).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function dto(row) {
  if (!row) return null;
  return {
    id: row.id,
    untilOn: row.until_day || (row.until_on instanceof Date ? row.until_on.toISOString().slice(0, 10) : String(row.until_on).slice(0, 10)),
    reason: row.reason,
    createdAt: row.created_at,
    createdByName: row.created_by_prenom ? `${row.created_by_prenom} ${row.created_by_nom || ""}`.trim() : null,
    createdByRole: row.created_by_role || null,
    endedAt: row.ended_at || null,
    endKind: row.end_kind || null
  };
}

// Personnes qui suivent l'étudiant : son conseiller et ses Gestionnaires de dossiers (candidatures en cours, entretien confirmé).
async function teamOf(studentId) {
  const profile = await studentRepo.ensureProfile(studentId);
  const rows = await query(
    `SELECT DISTINCT assigned_rdv_id AS id FROM university_applications WHERE student_id = $1 AND assigned_rdv_id IS NOT NULL AND status <> 'CLOSED'
     UNION SELECT DISTINCT rdv_id FROM student_interviews WHERE student_id = $1 AND rdv_id IS NOT NULL AND confirmed_at IS NOT NULL`,
    [studentId]
  );
  return { profile, salesId: profile.assigned_sales_id || null, rdvIds: [...new Set(rows.rows.map((r) => r.id).filter(Boolean))] };
}

async function assertCanManage(auth, studentId) {
  const user = await userRepo.findById(studentId);
  if (!user || user.role !== "STUDENT") throw fail("Étudiant introuvable.", 404);
  const roles = authRoles(auth);
  if (roles.includes("ADMIN")) return user;
  if (!roles.includes("SALES") && !roles.includes("RDV")) throw fail("Action réservée au conseiller, au Gestionnaire de dossiers ou à l'admin.", 403);
  const profile = await studentRepo.ensureProfile(studentId);
  if (!(await canViewStudent(auth, studentId, profile.assigned_sales_id))) throw fail("Vous n'avez pas accès à ce dossier.", 403);
  return user;
}

function parseInput(payload) {
  const untilOn = String(payload?.untilOn || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(untilOn) || Number.isNaN(new Date(`${untilOn}T12:00:00`).getTime())) throw fail("Choisissez la date de reprise du dossier.", 400);
  if (untilOn <= today()) throw fail("La date de reprise doit être dans le futur.", 400);
  const max = new Date();
  max.setMonth(max.getMonth() + MAX_MONTHS);
  if (untilOn > max.toISOString().slice(0, 10)) throw fail(`La mise en attente ne peut pas dépasser ${MAX_MONTHS} mois.`, 400);
  const reason = String(payload?.reason || "").trim().replace(/\s+/g, " ");
  if (reason.length < 3) throw fail("Indiquez le motif de la mise en attente.", 400);
  if (reason.length > 500) throw fail("Le motif est trop long (500 caractères maximum).", 400);
  return { untilOn, reason };
}

function staffLink(scope, studentId) {
  const base = scope === "RDV" ? `/rdv/etudiants/${studentId}` : `/conseiller/etudiants/${studentId}`;
  return notificationService.focusLink(base, "section:hold");
}

// Prévient le conseiller et les Gestionnaires de dossiers (sauf l'auteur), et l'admin si demandé.
async function notifyTeam(studentId, payload, { except = null, admins = false } = {}) {
  const { salesId, rdvIds } = await teamOf(studentId);
  if (salesId && salesId !== except) await notificationService.notify(salesId, { ...payload, link: staffLink("SALES", studentId) }).catch(() => undefined);
  for (const rdvId of rdvIds) {
    if (rdvId === except) continue;
    await notificationService.notify(rdvId, { ...payload, link: staffLink("RDV", studentId), coverItem: studentId, coverScope: "RDV" }).catch(() => undefined);
  }
  if (admins) await notificationService.notifyAdmins({ ...payload, link: staffLink("ADMIN", studentId) }).catch(() => undefined);
}

async function notifyStudent(student, { title, body, kind, untilOn }) {
  await notificationService.notify(student.id, { type: kind === "RESUMED" ? "DOSSIER_RESUMED" : "DOSSIER_ON_HOLD", title, body, link: notificationService.focusLink("/espace", untilOn && kind !== "RESUMED" ? "section:hold" : "section:progression") }).catch(() => undefined);
  try {
    if (student.email) await require("./emailService").sendHoldEmail(student.email, student.prenom, { kind, untilLabel: untilOn ? frDay(untilOn) : null });
  } catch (err) {
    logger.error("E-mail de mise en attente non envoyé", { studentId: student.id, message: err.message });
  }
}

async function getForStaff(auth, studentId) {
  const profile = await studentRepo.ensureProfile(studentId);
  if (!(await canViewStudent(auth, studentId, profile.assigned_sales_id))) throw fail("Vous n'avez pas accès à ce dossier.", 403);
  const history = await holdRepo.listForStudent(studentId);
  const active = await holdRepo.findActive(studentId);
  return { active: dto(active), history: history.filter((h) => h.ended_at).slice(0, 10).map(dto) };
}

async function getMine(studentId) {
  const active = await holdRepo.findActive(studentId);
  return active ? { untilOn: dto(active).untilOn } : null;
}

// Mettre en attente, ou modifier la date / le motif d'une mise en attente en cours.
async function setHold(auth, studentId, payload) {
  const student = await assertCanManage(auth, studentId);
  const { untilOn, reason } = parseInput(payload);
  const open = await holdRepo.findOpen(studentId);
  const who = `${student.prenom} ${student.nom}`.trim();
  const actor = await userRepo.findById(auth.sub);
  const actorLabel = actor ? `${actor.prenom} ${actor.nom}`.trim() : "L'équipe";
  // L'admin est prévenu quand c'est le conseiller ou le gestionnaire qui agit.
  const admins = !authRoles(auth).includes("ADMIN");

  if (open) {
    const previous = dto(open).untilOn;
    await holdRepo.update(open.id, { untilOn, reason, updatedBy: auth.sub });
    if (previous !== untilOn) {
      await notifyStudent(student, { kind: "CHANGED", untilOn, title: "Date de reprise modifiée", body: `Votre dossier reprendra le ${frDay(untilOn)}.` });
      await notifyTeam(studentId, { type: "DOSSIER_ON_HOLD", title: `En attente jusqu'au ${frDay(untilOn)} : ${who}`, body: `${actorLabel} a déplacé la reprise du dossier au ${frDay(untilOn)}. Motif : ${reason}` }, { except: auth.sub, admins });
    }
  } else {
    await holdRepo.create({ studentId, untilOn, reason, createdBy: auth.sub });
    await notifyStudent(student, { kind: "STARTED", untilOn, title: "Votre dossier est en attente", body: `Votre dossier est mis en pause. Il reprendra le ${frDay(untilOn)} : votre équipe vous recontactera.` });
    await notifyTeam(studentId, { type: "DOSSIER_ON_HOLD", title: `Dossier en attente : ${who}`, body: `${actorLabel} a mis le dossier en attente jusqu'au ${frDay(untilOn)}. Motif : ${reason}` }, { except: auth.sub, admins });
  }
  return getForStaff(auth, studentId);
}

// « Reprendre maintenant » : le dossier revient tout de suite à son étape.
async function resume(auth, studentId) {
  const student = await assertCanManage(auth, studentId);
  const open = await holdRepo.findOpen(studentId);
  if (!open) throw fail("Ce dossier n'est pas en attente.", 400);
  await holdRepo.end(open.id, { endedBy: auth.sub, kind: "RESUMED" });
  const who = `${student.prenom} ${student.nom}`.trim();
  const actor = await userRepo.findById(auth.sub);
  await notifyStudent(student, { kind: "RESUMED", title: "Votre dossier reprend", body: "Votre dossier n'est plus en attente : votre équipe reprend son suivi." });
  await notifyTeam(studentId, { type: "DOSSIER_RESUMED", title: `Dossier repris : ${who}`, body: `${actor ? `${actor.prenom} ${actor.nom}`.trim() : "L'équipe"} a repris le dossier (il n'est plus en attente).` }, { except: auth.sub, admins: !authRoles(auth).includes("ADMIN") });
  return getForStaff(auth, studentId);
}

// Tâche horaire : rappel 7 jours avant, puis retour du dossier à la date (admin, conseiller, gestionnaire(s), étudiant).
async function runHoldJobs() {
  for (const row of await holdRepo.listReminderDue(7)) {
    const student = await userRepo.findById(row.student_id);
    const who = student ? `${student.prenom} ${student.nom}`.trim() : "Un étudiant";
    const day = dto(row).untilOn;
    await notifyTeam(row.student_id, { type: "DOSSIER_ON_HOLD", title: `Reprise le ${frDay(day)} : ${who}`, body: `Le dossier en attente reprend dans quelques jours (${frDay(day)}). Motif de l'attente : ${row.reason}` }, { admins: true });
    await holdRepo.markReminded(row.id);
  }
  for (const row of await holdRepo.listExpired()) {
    const ended = await holdRepo.end(row.id, { kind: "EXPIRED" });
    if (!ended) continue;
    const student = await userRepo.findById(row.student_id);
    if (!student) continue;
    const who = `${student.prenom} ${student.nom}`.trim();
    await notifyTeam(row.student_id, { type: "DOSSIER_RESUMED", title: `Dossier de retour : ${who}`, body: `La date de reprise est arrivée : le dossier revient dans votre suivi, à son étape. Motif de l'attente : ${row.reason}` }, { admins: true });
    await notifyStudent(student, { kind: "RESUMED", title: "Votre dossier reprend", body: "La date prévue est arrivée : votre équipe reprend le suivi de votre dossier." });
  }
}

module.exports = { getForStaff, getMine, setHold, resume, runHoldJobs, activeStudentIds: holdRepo.activeStudentIds, activeUntilByStudent: holdRepo.activeUntilByStudent };
