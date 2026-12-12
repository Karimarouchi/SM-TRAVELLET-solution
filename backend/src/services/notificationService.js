const logger = require("../logger");
const repo = require("../repositories/notificationRepository");
const userRepo = require("../repositories/userRepository");
const studentRepo = require("../repositories/studentRepository");
const passport = require("./passport");
const leaveCover = require("./leaveCover");

function fail(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// Une notification ne doit jamais faire échouer l'action qui la déclenche
// (valider un document, attribuer un étudiant...) : les erreurs sont
// seulement journalisées.
// payload.coverItem / payload.coverScope (facultatifs) : l'étudiant (ou le contact WhatsApp) concerné,
// pour prévenir aussi le remplaçant d'un destinataire en congé. Sans eux, l'étudiant est lu dans le lien.
async function notify(userIds, payload) {
  const ids = [...new Set([].concat(userIds).filter(Boolean))];
  const { coverItem, coverScope, ...stored } = payload;
  try {
    await repo.createForUsers(ids, stored);
    await forwardToCovers(ids, stored, coverItem, coverScope);
  } catch (error) {
    logger.error("Échec de la création d'une notification", { message: error.message, type: payload.type });
  }
}

const STUDENT_LINK = /^\/(?:conseiller\/etudiants|admin\/students|rdv\/etudiants)\/([0-9a-f-]{36})/i;

// Destinataire en congé avec remplaçants : une copie va au remplaçant qui traite cet étudiant.
// Les commissions restent personnelles et ne sont jamais copiées.
async function forwardToCovers(ids, stored, coverItem, coverScope) {
  if (String(stored.type || "").startsWith("COMMISSION")) return;
  const item = coverItem || String(stored.link || "").match(STUDENT_LINK)?.[1] || null;
  if (!item) return;
  await leaveCover.ready();
  const scope = coverScope || (String(stored.link || "").startsWith("/rdv") ? "RDV" : "SALES");
  const copies = new Map();
  for (const id of ids) {
    if (!leaveCover.absenceOf(id)) continue;
    const handler = leaveCover.handlerFor(id, item, scope);
    if (handler && handler !== id && !ids.includes(handler)) copies.set(handler, leaveCover.ownerName(id));
  }
  for (const [handler, ownerName] of copies) {
    await repo.createForUsers([handler], { ...stored, title: `Remplacement de ${ownerName || "un collègue"} · ${stored.title}` });
  }
}

// Lien de notification qui ouvre la page puis descend sur l'élément visé (voir FocusScroller côté interface).
function focusLink(base, key) {
  return `${base}${base.includes("?") ? "&" : "?"}focus=${encodeURIComponent(key)}`;
}

async function notifyAdmins(payload) {
  try {
    await notify(await repo.listActiveAdminIds(), payload);
  } catch (error) {
    logger.error("Échec de la notification des admins", { message: error.message, type: payload.type });
  }
}

async function notifyStudentAssigned(salesId, studentId) {
  if (!salesId) return;
  try {
    const student = await userRepo.findById(studentId);
    await notify(salesId, {
      type: "STUDENT_ASSIGNED",
      title: "Nouvel étudiant attribué",
      body: `${student ? `${student.prenom} ${student.nom}` : "Un étudiant"} vous a été attribué.`,
      link: `/conseiller/etudiants/${studentId}`
    });
    await notifyPassportRisk(studentId, { admins: false, salesId });
  } catch (error) {
    logger.error("Échec de la notification d'attribution", { message: error.message });
  }
}

// Passeport expiré ou qui expire dans moins de 24 mois : prévient l'admin
// et/ou le conseiller. Ne fait rien si le passeport est valide ou inconnu.
async function notifyPassportRisk(studentId, { admins = true, salesId = null } = {}) {
  try {
    const [student, profile] = await Promise.all([userRepo.findById(studentId), studentRepo.findByUserId(studentId)]);
    if (!student || !profile) return;
    const expiresOn = passport.formatExpiry(profile.passport_expires_on);
    const status = passport.passportStatus({ hasPassport: profile.has_passport, expiresOn });
    if (!passport.isRisky(status)) return;

    const name = `${student.prenom} ${student.nom}`.trim();
    const expiry = passport.parseExpiry(expiresOn);
    const label = expiry.toLocaleDateString("fr-FR");
    const months = passport.monthsLeft(expiry);
    const payload = {
      type: "PASSPORT_EXPIRING",
      title: status === "EXPIRED" ? `Passeport expiré : ${name}` : `Passeport à renouveler : ${name}`,
      body:
        status === "EXPIRED"
          ? `Le passeport de ${name} a expiré le ${label}. Il doit être renouvelé avant toute démarche.`
          : `Le passeport de ${name} expire le ${label} (dans ${months < 1 ? "moins d'un mois" : `${months} mois`}), soit moins de ${passport.PASSPORT_MIN_VALIDITY_MONTHS} mois de validité.`,
      link: `/conseiller/etudiants/${studentId}`
    };
    if (admins) await notifyAdmins(payload);
    if (salesId) await notify(salesId, payload);
  } catch (error) {
    logger.error("Échec de la notification de passeport", { message: error.message });
  }
}

function mapNotification(row) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body || "",
    link: row.link || null,
    read: Boolean(row.read_at),
    createdAt: new Date(row.created_at).toISOString()
  };
}

// "hr" ou "clients" : la cloche de l'admin ne montre que l'espace ouvert. Sans valeur : tout.
function areaOf(value) {
  return value === "hr" || value === "clients" ? value : null;
}

async function list(auth, { before, limit, unread, area }) {
  const pageSize = Math.min(Math.max(Number(limit) || 30, 1), 100);
  const beforeDate = before && !Number.isNaN(Date.parse(before)) ? new Date(before) : null;
  const rows = await repo.listForUser(auth.sub, { before: beforeDate, limit: pageSize, unreadOnly: unread === "true", area: areaOf(area) });
  return { notifications: rows.map(mapNotification), hasMore: rows.length === pageSize };
}

async function unreadCount(auth, area) {
  return repo.unreadCount(auth.sub, areaOf(area));
}

async function markRead(auth, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) throw fail("Notification introuvable.", 404);
  await repo.markRead(auth.sub, id);
}

async function markAllRead(auth, area) {
  await repo.markAllRead(auth.sub, areaOf(area));
}

module.exports = {
  focusLink, notify, notifyAdmins, notifyStudentAssigned, notifyPassportRisk, list, unreadCount, markRead, markAllRead };
