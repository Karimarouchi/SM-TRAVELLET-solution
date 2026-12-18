const { query } = require("../../db");

// Actions prioritaires calculées sur les dossiers (entretien université, rendez-vous visa, dossier visa non déposé)
// + boutons « Reporter » / « Terminer » propres à chaque utilisateur.
const WINDOW_DAYS = 15; // alerte 15 jours avant un événement
const FILING_DAYS = 15; // dossier non déposé 15 jours après la réunion, revérifié tous les 15 jours
const RETURN_BEFORE_EVENT_DAYS = 2;
const PAYMENT_SNOOZE_DAYS = 2;
const DAY = 86400000;

function fail(message, status) {
  return Object.assign(new Error(message), { status });
}

const ymd = (date) => new Date(date).toISOString().slice(0, 10);
const today = () => ymd(Date.now());
const addDays = (isoDay, days) => ymd(new Date(`${isoDay}T12:00:00Z`).getTime() + days * DAY);
const daysBetween = (fromDay, toDay) => Math.round((new Date(`${toDay}T12:00:00Z`) - new Date(`${fromDay}T12:00:00Z`)) / DAY);
const fr = (isoDay) => new Date(`${isoDay}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });
const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;

async function listCandidates() {
  const result = await query(
    `SELECT ua.id, ua.student_id, ua.status, ua.visa_status, ua.assigned_rdv_id, ua.interview_date, ua.visa_embassy_appointment_at,
            ua.visa_prep_meeting_at, ua.staff_meet_at,
            u.prenom AS student_prenom, u.nom AS student_nom, c.name AS country_name, cu.name AS university_name
     FROM university_applications ua
     JOIN users u ON u.id = ua.student_id
     JOIN student_profiles sp ON sp.user_id = ua.student_id
     JOIN countries c ON c.id = ua.country_id
     JOIN country_universities cu ON cu.id = ua.university_id
     WHERE ua.status <> 'CLOSED' AND sp.closed_at IS NULL
       AND (ua.interview_date IS NOT NULL OR ua.visa_embassy_appointment_at IS NOT NULL OR ua.visa_prep_meeting_at IS NOT NULL OR ua.staff_meet_at IS NOT NULL)`
  );
  return result.rows;
}

// Toutes les actions de dossier du moment. audience : qui doit les voir (ADMIN toujours ; le gestionnaire du dossier pour « visa non déposé »).
async function computeItems() {
  const rows = await listCandidates();
  // Dossiers « En attente » : aucune action prioritaire pendant la pause.
  const onHold = await require("../repositories/studentHoldRepository").activeStudentIds();
  const now = today();
  const items = [];
  for (const app of rows) {
    if (onHold.has(app.student_id)) continue;
    const student = `${app.student_prenom} ${app.student_nom}`.trim();
    const link = `/conseiller/etudiants/${app.student_id}`;

    // 1) Entretien avec l'université dans les 15 prochains jours.
    if (app.interview_date && ["INTERVIEW_REQUIRED", "INTERVIEW_SCHEDULED"].includes(app.status)) {
      const day = ymd(app.interview_date);
      const left = daysBetween(now, day);
      if (left >= 0 && left <= WINDOW_DAYS) {
        items.push({
          key: `uni-interview:${app.id}`, kind: "uni-interview", eventDay: day, applicationId: app.id, studentId: app.student_id, rdvId: app.assigned_rdv_id || null,
          student, problem: `Entretien avec ${app.university_name} ${left === 0 ? "aujourd'hui" : `dans ${plural(left, "jour")}`} (${fr(day)})`,
          sinceDays: null, daysLeft: left, tone: left <= 3 ? "danger" : "warning", link, actionLabel: "Préparer l'entretien", admin: true, rdv: false
        });
      }
    }

    // 2) Rendez-vous visa à l'ambassade dans les 15 prochains jours.
    if (app.visa_embassy_appointment_at && !["ACCEPTED", "REJECTED"].includes(app.visa_status || "")) {
      const day = ymd(app.visa_embassy_appointment_at);
      const left = daysBetween(now, day);
      if (left >= 0 && left <= WINDOW_DAYS) {
        items.push({
          key: `visa-embassy:${app.id}`, kind: "visa-embassy", eventDay: day, applicationId: app.id, studentId: app.student_id, rdvId: app.assigned_rdv_id || null,
          student, problem: `Rendez-vous visa à l'ambassade ${left === 0 ? "aujourd'hui" : `dans ${plural(left, "jour")}`} (${fr(day)}) · ${app.country_name}`,
          sinceDays: null, daysLeft: left, tone: left <= 3 ? "danger" : "warning", link, actionLabel: "Vérifier le dossier visa", admin: true, rdv: false
        });
      }
    }

    // 3) Réunion de préparation visa ou entretien équipe passé depuis 15 jours, dossier visa pas encore déposé.
    if (app.status === "ACCEPTED" && !["SUBMITTED", "ACCEPTED", "REJECTED"].includes(app.visa_status || "")) {
      const meetings = [app.visa_prep_meeting_at, app.staff_meet_at].filter(Boolean).map(ymd).filter((day) => day <= now).sort();
      const last = meetings[meetings.length - 1];
      if (last && daysBetween(last, now) >= FILING_DAYS) {
        items.push({
          key: `visa-filing:${app.id}`, kind: "visa-filing", eventDay: last, applicationId: app.id, studentId: app.student_id, rdvId: app.assigned_rdv_id || null,
          student, problem: `Dossier visa non déposé : réunion il y a ${plural(daysBetween(last, now), "jour")} (${fr(last)})`,
          sinceDays: daysBetween(last, now), tone: "danger", link: `/rdv/etudiants/${app.student_id}`, actionLabel: "Relancer l'étudiant", admin: true, rdv: true
        });
      }
    }
  }
  return items;
}

// Date de retour d'une alerte reportée : 2 jours avant l'événement (ou le jour J si on est déjà dans les 2 jours),
// 15 jours plus tard pour un dossier non déposé, 2 jours plus tard pour un paiement bloqué.
function returnDayFor(item) {
  const now = today();
  if (item.kind === "visa-filing") return addDays(now, FILING_DAYS);
  if (item.kind === "payment") return addDays(now, PAYMENT_SNOOZE_DAYS);
  const before = addDays(item.eventDay, -RETURN_BEFORE_EVENT_DAYS);
  if (before > now) return before;
  if (item.eventDay > now) return item.eventDay;
  return addDays(now, 1);
}

async function actionsOf(userId) {
  const result = await query("SELECT alert_key, action, return_on, signature FROM priority_alert_actions WHERE user_id = $1", [userId]);
  return new Map(result.rows.map((row) => [row.alert_key, { action: row.action, returnOn: row.return_on ? ymd(row.return_on) : null, signature: row.signature }]));
}

// Retire les alertes que cet utilisateur a reportées (jusqu'à leur date de retour) ou terminées.
// signature : nombre d'éléments d'une alerte groupée (paiements) ; si elle grossit, l'alerte revient.
function visibleFor(saved, key, signature = 1) {
  const entry = saved.get(key);
  if (!entry) return true;
  if (signature > entry.signature) return true;
  if (entry.action === "DONE") return false;
  return !(entry.returnOn && entry.returnOn > today());
}

async function itemsForUser(auth, { role }) {
  const saved = await actionsOf(auth.sub);
  const items = await computeItems();
  return items
    .filter((item) => (role === "ADMIN" ? item.admin : item.rdv && item.rdvId === auth.sub))
    .filter((item) => visibleFor(saved, item.key))
    .sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999) || (b.sinceDays || 0) - (a.sinceDays || 0));
}

// Alertes groupées déjà existantes (paiement bloqué) : même mécanique, clé fixe.
async function filterGrouped(userId, alerts) {
  const saved = await actionsOf(userId);
  return alerts.filter((alert) => !alert.actionKey || visibleFor(saved, alert.actionKey, alert.signature || 1));
}

async function act(auth, role, { key, action, signature }) {
  if (!["SNOOZE", "DONE"].includes(action)) throw fail("Action inconnue.", 400);
  let returnOn = null;
  let sig = 1;
  if (key === "late-visa-payment" || key === "late-registration-payment") {
    if (role !== "ADMIN") throw fail("Action réservée à l'admin.", 403);
    returnOn = action === "SNOOZE" ? returnDayFor({ kind: "payment" }) : null;
    sig = Math.max(1, Number(signature) || 1);
  } else {
    const item = (await computeItems()).find((candidate) => candidate.key === key);
    // Alerte disparue entre-temps (dossier traité) : rien à enregistrer.
    if (!item) return { ok: true, gone: true };
    if (role === "ADMIN" ? !item.admin : !(item.rdv && item.rdvId === auth.sub)) throw fail("Cette action ne vous concerne pas.", 403);
    returnOn = action === "SNOOZE" ? returnDayFor(item) : null;
  }
  await query(
    `INSERT INTO priority_alert_actions (user_id, alert_key, action, return_on, signature)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id, alert_key) DO UPDATE SET action = EXCLUDED.action, return_on = EXCLUDED.return_on, signature = EXCLUDED.signature, created_at = NOW()`,
    [auth.sub, key, action, returnOn, sig]
  );
  return { ok: true, returnOn };
}

module.exports = { itemsForUser, filterGrouped, act, computeItems };
