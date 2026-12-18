const { query } = require("../../db");

// Indicateurs de pilotage de l'admin (hors graphiques du dashboard) : refus
// reportés, taux d'acceptation et de visa, délais, finances, commissions,
// nouveaux étudiants et dossiers sans RDV. Tout est calculé sur les données
// réelles ; les montants sont renvoyés par devise (TND / EUR), jamais mélangés.

const round1 = (value) => Math.round(Number(value || 0) * 10) / 10;
const pct = (num, den) => (den > 0 ? Math.round((num / den) * 100) : null);

async function postponed() {
  const { rows } = await query(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE retry_on <= CURRENT_DATE + 30)::int AS due30,
            COUNT(*) FILTER (WHERE postponed_kind = 'VISA')::int AS visa,
            COUNT(*) FILTER (WHERE postponed_kind IS DISTINCT FROM 'VISA')::int AS application
     FROM university_applications WHERE status = 'POSTPONED'`
  );
  return rows[0];
}

async function universityAcceptance() {
  // Accepté = a atteint l'étape visa ou est « Accepté » ; refusé = refus sans visa
  // (y compris refus reporté ou clôturé ensuite).
  const { rows } = await query(
    `SELECT c.name AS country,
            COUNT(*) FILTER (WHERE ua.status = 'ACCEPTED' OR ua.visa_status IS NOT NULL)::int AS accepted,
            COUNT(*) FILTER (
              WHERE ua.visa_status IS NULL AND (
                ua.status = 'REJECTED'
                OR (ua.status IN ('POSTPONED', 'CLOSED') AND ua.decision_at IS NOT NULL)
              )
            )::int AS rejected
     FROM university_applications ua
     JOIN countries c ON c.id = ua.country_id
     GROUP BY c.name`
  );
  const byCountry = rows
    .map((r) => ({ country: r.country, accepted: r.accepted, rejected: r.rejected, decided: r.accepted + r.rejected, rate: pct(r.accepted, r.accepted + r.rejected) }))
    .filter((r) => r.decided > 0)
    .sort((a, b) => b.decided - a.decided);
  const accepted = byCountry.reduce((s, r) => s + r.accepted, 0);
  const rejected = byCountry.reduce((s, r) => s + r.rejected, 0);
  return { accepted, rejected, decided: accepted + rejected, rate: pct(accepted, accepted + rejected), byCountry: byCountry.slice(0, 5) };
}

async function visaOutcome() {
  // Les refus viennent de l'historique : un visa refusé puis redéposé reste compté.
  const { rows } = await query(
    `SELECT
       (SELECT COUNT(*)::int FROM university_applications WHERE visa_status = 'ACCEPTED') AS obtained,
       (SELECT COUNT(*)::int FROM application_history WHERE new_status = 'VISA_REJECTED') AS rejected,
       (SELECT COUNT(*)::int FROM university_applications WHERE visa_status = 'SUBMITTED') AS pending`
  );
  const { obtained, rejected, pending } = rows[0];
  return { obtained, rejected, pending, rate: pct(obtained, obtained + rejected) };
}

async function averageDelays() {
  const { rows } = await query(
    `SELECT
       AVG(EXTRACT(EPOCH FROM (decision_at - applied_at)) / 86400)
         FILTER (WHERE decision_at IS NOT NULL AND applied_at IS NOT NULL AND decision_at >= applied_at) AS university_days,
       AVG(EXTRACT(EPOCH FROM (visa_decision_at - visa_submitted_at)) / 86400)
         FILTER (WHERE visa_decision_at IS NOT NULL AND visa_submitted_at IS NOT NULL AND visa_decision_at >= visa_submitted_at) AS visa_days
     FROM university_applications`
  );
  return {
    universityDays: rows[0].university_days === null ? null : round1(rows[0].university_days),
    visaDays: rows[0].visa_days === null ? null : round1(rows[0].visa_days)
  };
}

async function finances() {
  const [month, outstanding, blocked] = await Promise.all([
    query(
      `SELECT currency,
              COALESCE(SUM(amount) FILTER (WHERE paid_at >= date_trunc('month', CURRENT_DATE)), 0)::float AS this_month,
              COALESCE(SUM(amount) FILTER (
                WHERE paid_at >= date_trunc('month', CURRENT_DATE) - INTERVAL '1 month'
                  AND paid_at < date_trunc('month', CURRENT_DATE)
              ), 0)::float AS last_month
       FROM student_payments WHERE status = 'ACTIVE' GROUP BY currency`
    ),
    query(
      `SELECT pl.currency,
              COALESCE(SUM(GREATEST(pl.tranche1_due - COALESCE(pp.p1, 0), 0) + GREATEST(pl.tranche2_due - COALESCE(pp.p2, 0), 0)), 0)::float AS outstanding
       FROM payment_plans pl
       LEFT JOIN LATERAL (
         SELECT SUM(amount) FILTER (WHERE tranche = 1) AS p1, SUM(amount) FILTER (WHERE tranche = 2) AS p2
         FROM student_payments WHERE plan_id = pl.id AND status = 'ACTIVE'
       ) pp ON TRUE
       GROUP BY pl.currency`
    ),
    query(
      `SELECT COUNT(*)::int AS count
       FROM university_applications ua
       JOIN payment_plans pl ON pl.student_id = ua.student_id AND pl.country_id = ua.country_id
       LEFT JOIN LATERAL (
         SELECT COALESCE(SUM(amount), 0) AS p2 FROM student_payments
         WHERE plan_id = pl.id AND tranche = 2 AND status = 'ACTIVE'
       ) pp ON TRUE
       WHERE ua.visa_status = 'PREPARATION' AND pl.tranche2_due > pp.p2`
    )
  ]);
  const currencies = new Set([...month.rows.map((r) => r.currency), ...outstanding.rows.map((r) => r.currency)]);
  const perCurrency = [...currencies].sort().map((currency) => {
    const m = month.rows.find((r) => r.currency === currency);
    const o = outstanding.rows.find((r) => r.currency === currency);
    return { currency, thisMonth: m?.this_month || 0, lastMonth: m?.last_month || 0, outstanding: o?.outstanding || 0 };
  });
  return { perCurrency, visaBlocked: blocked.rows[0].count };
}

async function commissions() {
  const due = await query("SELECT COALESCE(SUM(amount_dinar), 0)::float AS total FROM commission_earnings WHERE payout_id IS NULL");
  const { rows } = await query(
    `SELECT role,
            COALESCE(SUM(amount_dinar) FILTER (WHERE earned_at >= date_trunc('month', CURRENT_DATE)), 0)::float AS this_month,
            COALESCE(SUM(amount_dinar) FILTER (
              WHERE earned_at >= date_trunc('month', CURRENT_DATE) - INTERVAL '1 month'
                AND earned_at < date_trunc('month', CURRENT_DATE)
            ), 0)::float AS last_month
     FROM commission_earnings GROUP BY role`
  );
  const pick = (role, key) => rows.find((r) => r.role === role)?.[key] || 0;
  return {
    salesThisMonth: pick("SALES", "this_month"),
    rdvThisMonth: pick("RDV", "this_month"),
    totalThisMonth: pick("SALES", "this_month") + pick("RDV", "this_month"),
    totalLastMonth: pick("SALES", "last_month") + pick("RDV", "last_month"),
    dueTotal: due.rows[0].total
  };
}

async function newStudents() {
  const { rows } = await query(
    `SELECT
       COUNT(*) FILTER (WHERE created_at >= date_trunc('week', CURRENT_DATE))::int AS this_week,
       COUNT(*) FILTER (WHERE created_at >= date_trunc('week', CURRENT_DATE) - INTERVAL '1 week' AND created_at < date_trunc('week', CURRENT_DATE))::int AS last_week,
       COUNT(*) FILTER (WHERE created_at >= date_trunc('month', CURRENT_DATE))::int AS this_month,
       COUNT(*) FILTER (WHERE created_at >= date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' AND created_at < date_trunc('month', CURRENT_DATE))::int AS last_month
     FROM users WHERE role = 'STUDENT'`
  );
  const r = rows[0];
  return { thisWeek: r.this_week, lastWeek: r.last_week, thisMonth: r.this_month, lastMonth: r.last_month };
}

async function withoutRdv() {
  const { rows } = await query(
    `SELECT COUNT(*)::int AS count FROM university_applications ua WHERE ua.status = 'ACCEPTED' AND ua.assigned_rdv_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM student_profiles sp WHERE sp.user_id = ua.student_id AND sp.imported_year IS NOT NULL)`
  );
  return rows[0].count;
}

async function getInsights() {
  const [post, acceptance, visa, delays, fin, comm, students, noRdv] = await Promise.all([
    postponed(),
    universityAcceptance(),
    visaOutcome(),
    averageDelays(),
    finances(),
    commissions(),
    newStudents(),
    withoutRdv()
  ]);
  return { postponed: post, acceptance, visa, delays, finances: fin, commissions: comm, newStudents: students, withoutRdv: noRdv };
}

// Statistiques par université :
//  - universities : étudiants arrivés au bout (université ET visa acceptés), année = acceptation du visa ;
//  - acceptations / refus : candidatures décidées par l'université (année = décision de la candidature).
// Le comptage est en candidatures (COUNT) pour acceptations/refus, en étudiants distincts pour « partis ».
async function universitySuccess(yearValue) {
  const parsed = Number(yearValue);
  const year = Number.isInteger(parsed) && parsed >= 2000 && parsed <= 2100 ? parsed : null;
  const visaDecidedOn = "COALESCE(ua.visa_decision_at, ua.updated_at)";
  const appDecidedOn = "COALESCE(ua.decision_at, ua.updated_at)";
  const mapRow = (row) => ({ id: row.id, name: row.name, countryId: row.country_id, countryName: row.country_name, conventionnee: row.conventionnee, gender: row.gender, total: row.total });
  // Candidatures décidées par l'université, pour un statut donné (ACCEPTED ou REJECTED).
  const decidedBy = (status) =>
    query(
      `SELECT cu.id, cu.name, c.id AS country_id, c.name AS country_name, (cu.source = 'ADMIN') AS conventionnee,
              COALESCE(sp.gender, '') AS gender, COUNT(*)::int AS total
       FROM university_applications ua
       JOIN country_universities cu ON cu.id = ua.university_id
       JOIN countries c ON c.id = ua.country_id
       LEFT JOIN student_profiles sp ON sp.user_id = ua.student_id
       WHERE ua.status = $2
         AND ($1::int IS NULL OR EXTRACT(YEAR FROM ${appDecidedOn})::int = $1)
       GROUP BY cu.id, cu.name, c.id, c.name, cu.source, sp.gender
       ORDER BY total DESC, cu.name`,
      [year, status]
    );
  const [universities, acceptations, refus, years] = await Promise.all([
    query(
      `SELECT cu.id, cu.name, c.id AS country_id, c.name AS country_name, (cu.source = 'ADMIN') AS conventionnee,
              COALESCE(sp.gender, '') AS gender, COUNT(DISTINCT ua.student_id)::int AS total
       FROM university_applications ua
       JOIN country_universities cu ON cu.id = ua.university_id
       JOIN countries c ON c.id = ua.country_id
       LEFT JOIN student_profiles sp ON sp.user_id = ua.student_id
       WHERE ua.status = 'ACCEPTED' AND ua.visa_status = 'ACCEPTED'
         AND ($1::int IS NULL OR EXTRACT(YEAR FROM ${visaDecidedOn})::int = $1)
       GROUP BY cu.id, cu.name, c.id, c.name, cu.source, sp.gender
       ORDER BY total DESC, cu.name`,
      [year]
    ),
    decidedBy("ACCEPTED"),
    decidedBy("REJECTED"),
    // Années disponibles : décision de candidature (acceptée/refusée) ou acceptation du visa.
    query(
      `SELECT DISTINCT y FROM (
         SELECT EXTRACT(YEAR FROM ${appDecidedOn})::int AS y FROM university_applications ua WHERE ua.status IN ('ACCEPTED','REJECTED')
         UNION
         SELECT EXTRACT(YEAR FROM ${visaDecidedOn})::int AS y FROM university_applications ua WHERE ua.status = 'ACCEPTED' AND ua.visa_status = 'ACCEPTED'
       ) t WHERE y IS NOT NULL ORDER BY y DESC`
    )
  ]);
  return {
    year,
    years: years.rows.map((row) => row.y),
    universities: universities.rows.map(mapRow),
    acceptations: acceptations.rows.map(mapRow),
    refus: refus.rows.map(mapRow)
  };
}

// Liste complète des étudiants d'une université dont l'université ET le visa sont acceptés (même filtre d'année).
async function universityStudents(universityId, yearValue) {
  if (!/^[0-9a-f-]{36}$/i.test(String(universityId))) { const e = new Error("Université introuvable."); e.status = 404; throw e; }
  const parsed = Number(yearValue);
  const year = Number.isInteger(parsed) && parsed >= 2000 && parsed <= 2100 ? parsed : null;
  const decidedOn = "COALESCE(ua.visa_decision_at, ua.updated_at)";
  const { rows } = await query(
    `SELECT DISTINCT ON (u.id) u.id, u.prenom, u.nom, sp.gender, ua.field_of_study, ${decidedOn} AS decided_at, c.name AS country_name
     FROM university_applications ua
     JOIN users u ON u.id = ua.student_id
     JOIN countries c ON c.id = ua.country_id
     LEFT JOIN student_profiles sp ON sp.user_id = ua.student_id
     WHERE ua.university_id = $1 AND ua.status = 'ACCEPTED' AND ua.visa_status = 'ACCEPTED'
       AND ($2::int IS NULL OR EXTRACT(YEAR FROM ${decidedOn})::int = $2)
     ORDER BY u.id, ${decidedOn} DESC`,
    [universityId, year]
  );
  return rows
    .map((r) => ({ id: r.id, name: `${r.prenom || ""} ${r.nom || ""}`.trim(), gender: r.gender || "", fieldOfStudy: r.field_of_study || "", countryName: r.country_name, visaDecisionAt: r.decided_at }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

// Listes derrière les cartes « Indicateurs clés » : mêmes définitions que les compteurs.
const LIST_KINDS = {
  "new-week": { title: "Nouveaux étudiants · cette semaine" },
  "new-month": { title: "Nouveaux étudiants · ce mois-ci" },
  "uni-accepted": { title: "Acceptés par une université" },
  "uni-refused": { title: "Candidatures refusées" },
  "uni-pending": { title: "En attente de l'université" },
  "visa-obtained": { title: "Visas obtenus" },
  "visa-refused": { title: "Visas refusés" },
  "visa-pending": { title: "Visas en attente de décision" },
  postponed: { title: "Dossiers reportés" },
  slow: { title: "Dossiers les plus lents" }
};

async function indicatorList(kind) {
  if (!LIST_KINDS[kind]) { const e = new Error("Liste inconnue."); e.status = 404; throw e; }
  const appSelect = `SELECT ua.id AS app_id, u.id, u.prenom, u.nom, c.name AS country_name, cu.name AS university_name`;
  const appFrom = `FROM university_applications ua JOIN users u ON u.id = ua.student_id JOIN countries c ON c.id = ua.country_id JOIN country_universities cu ON cu.id = ua.university_id`;
  let rows = [];
  const line = (r, detail, badge, tone) => ({ key: r.app_id || r.id, studentId: r.id, name: `${r.prenom || ""} ${r.nom || ""}`.trim(), line: [r.university_name, r.country_name].filter(Boolean).join(" · "), detail, badge, badgeTone: tone });
  const fmt = (d) => (d ? new Date(d).toLocaleDateString("fr-FR") : "");
  if (kind === "new-week" || kind === "new-month") {
    const since = kind === "new-week" ? "date_trunc('week', CURRENT_DATE)" : "date_trunc('month', CURRENT_DATE)";
    rows = (await query(`SELECT u.id, u.prenom, u.nom, u.created_at, sp.onboarding_completed FROM users u LEFT JOIN student_profiles sp ON sp.user_id = u.id WHERE u.role = 'STUDENT' AND u.created_at >= ${since} ORDER BY u.created_at DESC LIMIT 300`)).rows;
    return { title: LIST_KINDS[kind].title, items: rows.map((r) => ({ key: r.id, studentId: r.id, name: `${r.prenom || ""} ${r.nom || ""}`.trim(), line: `Inscrit le ${fmt(r.created_at)}`, badge: r.onboarding_completed ? "Onboarding terminé" : "Onboarding en cours", badgeTone: r.onboarding_completed ? "success" : "neutral" })) };
  }
  const where = {
    "uni-accepted": "(ua.status = 'ACCEPTED' OR ua.visa_status IS NOT NULL)",
    "uni-refused": "(ua.visa_status IS NULL AND (ua.status = 'REJECTED' OR (ua.status IN ('POSTPONED','CLOSED') AND ua.decision_at IS NOT NULL)))",
    "uni-pending": "ua.status IN ('APPLIED','WAITING_UNIVERSITY_RESPONSE','INTERVIEW_REQUIRED','INTERVIEW_SCHEDULED','INTERVIEW_COMPLETED')",
    "visa-obtained": "ua.visa_status = 'ACCEPTED'",
    "visa-pending": "ua.visa_status = 'SUBMITTED'",
    postponed: "ua.status = 'POSTPONED'"
  }[kind];
  if (kind === "visa-refused") {
    rows = (await query(`SELECT DISTINCT ON (ua.student_id) ua.id AS app_id, u.id, u.prenom, u.nom, c.name AS country_name, cu.name AS university_name, h.changed_at AS at ${appFrom} JOIN application_history h ON h.application_id = ua.id AND h.new_status = 'VISA_REJECTED' ORDER BY ua.student_id, h.changed_at DESC LIMIT 300`)).rows;
    return { title: LIST_KINDS[kind].title, items: rows.map((r) => line(r, `Refusé le ${fmt(r.at)}`, "Visa refusé", "danger")) };
  }
  if (kind === "slow") {
    rows = (await query(`${appSelect}, ua.applied_at, ua.decision_at, (CURRENT_DATE - ua.applied_at::date) AS waiting ${appFrom} WHERE ua.applied_at IS NOT NULL AND ua.status IN ('APPLIED','WAITING_UNIVERSITY_RESPONSE','INTERVIEW_REQUIRED','INTERVIEW_SCHEDULED','INTERVIEW_COMPLETED') ORDER BY ua.applied_at ASC LIMIT 100`)).rows;
    return { title: "Dossiers les plus lents (sans réponse de l'université)", items: rows.map((r) => line(r, `Déposé le ${fmt(r.applied_at)}`, `${r.waiting} j`, Number(r.waiting) > 30 ? "danger" : "warning")) };
  }
  rows = (await query(`${appSelect}, ua.status, ua.visa_status, ua.retry_on, ua.postponed_kind ${appFrom} WHERE ${where} ORDER BY ua.updated_at DESC LIMIT 300`)).rows;
  return {
    title: LIST_KINDS[kind].title,
    items: rows.map((r) => line(r, kind === "postponed" ? (r.retry_on ? `À retenter le ${fmt(r.retry_on)}` : "") : "", kind === "postponed" ? (r.postponed_kind === "VISA" ? "Visa reporté" : "Candidature reportée") : undefined, "warning"))
  };
}

module.exports = { indicatorList, getInsights, universitySuccess, universityStudents };
