const { query } = require("../../db");
const { canAccessStudent } = require("../security/rbac");

// Actions que le conseiller règle en contactant l'étudiant : elles se masquent après le contact
// et reviennent le lendemain de la date de relance si rien n'a changé.
const SNOOZABLE_KEYS = ["payment", "passport", "onboarding", "stalled", "rejected"];
const DEFAULT_DELAY_DAYS = 3;
// Passeport : l'étudiant le refait ; l'action revient au bout de 15 jours si ce n'est pas réglé.
const PASSPORT_DELAY_DAYS = 14;

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function tunisToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function addDays(ymd, days) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Étudiants → { clé d'action → date de relance } pour les actions encore masquées (elles reviennent le jour de la date de relance).
async function activeSnoozes(studentIds) {
  if (!studentIds.length) return new Map();
  const today = tunisToday();
  const { rows } = await query(
    "SELECT student_id, action_key, to_char(followup_on, 'YYYY-MM-DD') AS followup_on FROM sales_action_followups WHERE student_id = ANY($1::uuid[]) AND followup_on > $2::date",
    [studentIds, today]
  );
  const set = new Set();
  for (const row of rows) set.add(`${row.student_id}:${row.action_key}`);
  return set;
}

async function contact(auth, studentId, body = {}) {
  const key = String(body.key || "");
  if (!SNOOZABLE_KEYS.includes(key)) throw fail("Action inconnue.");
  const profile = await query("SELECT assigned_sales_id FROM student_profiles WHERE user_id = $1", [studentId]);
  if (!profile.rows.length) throw fail("Étudiant introuvable.", 404);
  if (!canAccessStudent(auth, studentId, profile.rows[0].assigned_sales_id)) throw fail("Accès refusé.", 403);

  const today = tunisToday();
  let followupOn = addDays(today, key === "passport" ? PASSPORT_DELAY_DAYS : DEFAULT_DELAY_DAYS);
  if (body.followupOn && key !== "passport") {
    const wanted = String(body.followupOn).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(wanted) || wanted < today) throw fail("Date de relance invalide.");
    followupOn = wanted;
  }
  await query(
    `INSERT INTO sales_action_followups (student_id, action_key, contacted_by, contacted_at, followup_on)
     VALUES ($1, $2, $3, NOW(), $4::date)
     ON CONFLICT (student_id, action_key) DO UPDATE SET contacted_by = EXCLUDED.contacted_by, contacted_at = NOW(), followup_on = EXCLUDED.followup_on`,
    [studentId, key, auth.sub, followupOn]
  );
  return { ok: true, followupOn };
}

module.exports = { SNOOZABLE_KEYS, activeSnoozes, contact };
