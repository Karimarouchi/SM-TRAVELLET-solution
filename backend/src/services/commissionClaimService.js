const db = require("../../db");
const notificationService = require("./notificationService");
const notificationRepo = require("../repositories/notificationRepository");
const logger = require("../logger");
const { authRoles } = require("../security/rbac");

const STAGES = ["CODE_CLAIMED", "DOCUMENTS_VALIDATED", "APPLIED", "ACCEPTED", "VISA_DOCUMENTS_VALIDATED", "VISA_SUBMITTED", "VISA_ACCEPTED"];
const STAGE_LABELS = {
  CODE_CLAIMED: "Étudiant inscrit via un code",
  DOCUMENTS_VALIDATED: "Documents du dossier validés",
  APPLIED: "Candidature déposée",
  ACCEPTED: "Candidature acceptée",
  VISA_DOCUMENTS_VALIDATED: "Documents visa validés",
  VISA_SUBMITTED: "Prise de rendez-vous visa",
  VISA_ACCEPTED: "Visa accepté"
};

function fail(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

const UUID = /^[0-9a-f-]{36}$/i;

function dto(row) {
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.user_prenom ? `${row.user_prenom} ${row.user_nom || ""}`.trim() : undefined,
    role: row.user_role,
    studentId: row.student_id,
    studentName: row.student_prenom ? `${row.student_prenom} ${row.student_nom || ""}`.trim() : null,
    earningId: row.earning_id,
    stage: row.stage,
    stageLabel: row.stage ? STAGE_LABELS[row.stage] : null,
    message: row.message,
    status: row.status,
    adminNote: row.admin_note,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at
  };
}

const SELECT = `
  SELECT cc.*, u.prenom AS user_prenom, u.nom AS user_nom, u.role AS user_role, s.prenom AS student_prenom, s.nom AS student_nom
  FROM commission_claims cc
  JOIN users u ON u.id = cc.user_id
  LEFT JOIN users s ON s.id = cc.student_id`;

// Étudiants que l'employé suit (ceux sur lesquels il peut réclamer une commission).
async function myStudents(auth) {
  const roles = authRoles(auth);
  const found = new Map();
  if (roles.includes("RDV")) {
    const { rows } = await db.query(
      `SELECT DISTINCT u.id, u.prenom, u.nom FROM university_applications ua JOIN users u ON u.id = ua.student_id
       WHERE ua.assigned_rdv_id = $1
       UNION
       -- Étudiant réattribué depuis : ses commissions passées restent réclamables.
       SELECT u.id, u.prenom, u.nom FROM commission_earnings ce JOIN users u ON u.id = ce.student_id
       WHERE ce.user_id = $1`, [auth.sub]);
    for (const r of rows) found.set(r.id, r);
  }
  if (roles.includes("SALES")) {
    const { rows } = await db.query(
      `SELECT u.id, u.prenom, u.nom FROM student_profiles sp JOIN users u ON u.id = sp.user_id
       WHERE sp.assigned_sales_id = $1`, [auth.sub]);
    for (const r of rows) found.set(r.id, r);
  }
  return [...found.values()]
    .map((r) => ({ id: r.id, name: `${r.prenom || ""} ${r.nom || ""}`.trim() }))
    .sort((x, y) => x.name.localeCompare(y.name, "fr"));
}

async function create(auth, body) {
  const message = String(body.message || "").trim();
  if (message.length < 5) throw fail("Expliquez votre réclamation (5 caractères minimum).", 400);
  if (message.length > 1000) throw fail("Message trop long (1000 caractères maximum).", 400);

  let studentId = String(body.studentId || "").trim() || null;
  let earningId = String(body.earningId || "").trim() || null;
  let stage = String(body.stage || "").trim() || null;
  if (stage && !STAGES.includes(stage)) throw fail("Étape invalide.", 400);

  if (earningId) {
    if (!UUID.test(earningId)) throw fail("Commission introuvable.", 404);
    const earning = (await db.query("SELECT id, user_id, student_id, stage FROM commission_earnings WHERE id = $1", [earningId])).rows[0];
    if (!earning || earning.user_id !== auth.sub) throw fail("Commission introuvable.", 404);
    studentId = studentId || earning.student_id;
    stage = stage || earning.stage;
  }
  if (!studentId) throw fail("Choisissez l'étudiant concerné.", 400);
  if (!UUID.test(studentId)) throw fail("Étudiant introuvable.", 404);
  const mine = await myStudents(auth);
  if (!mine.some((s) => s.id === studentId)) throw fail("Vous ne pouvez réclamer que sur vos propres étudiants.", 403);

  const open = await db.query("SELECT 1 FROM commission_claims WHERE user_id = $1 AND student_id = $2 AND COALESCE(stage, '') = COALESCE($3, '') AND status = 'OPEN'", [auth.sub, studentId, stage]);
  if (open.rows.length) throw fail("Une réclamation est déjà en cours pour cet étudiant et cette étape.", 409);

  const created = await db.query(
    "INSERT INTO commission_claims (user_id, student_id, earning_id, stage, message) VALUES ($1, $2, $3, $4, $5) RETURNING id",
    [auth.sub, studentId, earningId, stage, message]
  );
  const claim = (await db.query(`${SELECT} WHERE cc.id = $1`, [created.rows[0].id])).rows[0];
  try {
    const admins = await notificationRepo.listActiveAdminIds();
    if (admins.length) {
      await notificationService.notify(admins, {
        type: "COMMISSION_CLAIM",
        title: `Réclamation de commission : ${dto(claim).userName}`,
        body: `${dto(claim).userName} signale un problème de commission pour ${dto(claim).studentName || "un étudiant"}${stage ? ` (${STAGE_LABELS[stage]})` : ""} : « ${message.slice(0, 140)} »`,
        link: `/admin/finance?tab=commissions&claim=${claim.id}`
      });
    }
  } catch (error) {
    logger.error("Notification de réclamation impossible", { message: error.message });
  }
  return dto(claim);
}

async function listMine(auth) {
  const { rows } = await db.query(`${SELECT} WHERE cc.user_id = $1 ORDER BY cc.created_at DESC LIMIT 100`, [auth.sub]);
  return rows.map(dto);
}

// Réclamations pour l'admin, avec les commissions déjà enregistrées pour l'étudiant concerné.
async function listAll(status) {
  const where = status === "OPEN" || status === "RESOLVED" || status === "REJECTED" ? "WHERE cc.status = $1" : "";
  const { rows } = await db.query(`${SELECT} ${where} ORDER BY (cc.status = 'OPEN') DESC, cc.created_at DESC LIMIT 200`, where ? [status] : []);
  const claims = rows.map(dto);
  // Une seule requête pour toutes les réclamations (au lieu d'une par réclamation).
  const withStudent = claims.filter((claim) => claim.studentId);
  const byPair = new Map();
  if (withStudent.length) {
    const e = await db.query(
      `SELECT id, user_id, student_id, stage, amount_dinar, earned_at, payout_id IS NOT NULL AS paid
         FROM commission_earnings
        WHERE user_id = ANY($1::uuid[]) AND student_id = ANY($2::uuid[])
        ORDER BY earned_at`,
      [[...new Set(withStudent.map((c) => c.userId))], [...new Set(withStudent.map((c) => c.studentId))]]
    );
    for (const r of e.rows) {
      const key = `${r.user_id}:${r.student_id}`;
      if (!byPair.has(key)) byPair.set(key, []);
      byPair.get(key).push({ id: r.id, stage: r.stage, stageLabel: STAGE_LABELS[r.stage], amountDinar: Number(r.amount_dinar), earnedAt: r.earned_at, paid: r.paid });
    }
  }
  for (const claim of claims) claim.earnings = claim.studentId ? byPair.get(`${claim.userId}:${claim.studentId}`) || [] : [];
  return claims;
}

async function resolve(auth, id, body) {
  if (!UUID.test(String(id))) throw fail("Réclamation introuvable.", 404);
  const status = String(body.status || "");
  if (!["RESOLVED", "REJECTED"].includes(status)) throw fail("Statut invalide.", 400);
  const note = String(body.note || "").trim().slice(0, 500);
  if (status === "REJECTED" && !note) throw fail("Un motif est obligatoire pour refuser une réclamation.", 400);
  const updated = await db.query(
    "UPDATE commission_claims SET status = $2, admin_note = $3, resolved_by = $4, resolved_at = NOW() WHERE id = $1 AND status = 'OPEN' RETURNING id",
    [id, status, note || null, auth.sub]
  );
  if (!updated.rows.length) throw fail("Cette réclamation est déjà traitée ou introuvable.", 409);
  const claim = (await db.query(`${SELECT} WHERE cc.id = $1`, [id])).rows[0];
  try {
    await notificationService.notify(claim.user_id, {
      type: "COMMISSION_CLAIM_ANSWER",
      title: status === "RESOLVED" ? "Réclamation de commission traitée" : "Réclamation de commission refusée",
      body: `${dto(claim).studentName ? `${dto(claim).studentName} : ` : ""}${status === "RESOLVED" ? "votre réclamation a été traitée." : "votre réclamation a été refusée."}${note ? ` ${note}` : ""}`,
      link: claim.user_role === "RDV" ? "/rdv/commissions" : "/conseiller/commissions"
    });
  } catch (error) {
    logger.error("Notification de réponse impossible", { message: error.message });
  }
  return dto(claim);
}

module.exports = { create, listMine, listAll, resolve, myStudents };
