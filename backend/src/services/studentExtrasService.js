const PDFDocument = require("pdfkit");
const path = require("path");
const db = require("../../db");

// Espace étudiant : reçu de paiement en PDF, et « Préparer mon départ » (après le visa).

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// ── Préparer mon départ ──────────────────────────────────────────────────────
// Liste fixe ; l'étudiant coche ce qui est fait. Les libellés sont dans l'interface.
const DEPARTURE_ITEMS = ["ticket", "housing", "insurance", "money", "originals", "copies", "arrival", "enrolment"];

async function getDeparture(auth) {
  const [items, profile] = await Promise.all([
    db.query("SELECT item_key, done_at FROM student_departure_items WHERE student_id = $1", [auth.sub]),
    db.query("SELECT departure_on FROM student_profiles WHERE user_id = $1", [auth.sub])
  ]);
  const done = new Map(items.rows.map((r) => [r.item_key, r.done_at]));
  const day = profile.rows[0]?.departure_on;
  return {
    departureOn: day ? (day instanceof Date ? `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}` : String(day).slice(0, 10)) : null,
    items: DEPARTURE_ITEMS.map((key) => ({ key, done: done.has(key), doneAt: done.get(key) || null }))
  };
}

async function setDepartureItem(auth, key, done) {
  if (!DEPARTURE_ITEMS.includes(key)) throw fail("Tâche inconnue.", 404);
  if (done) {
    await db.query("INSERT INTO student_departure_items (student_id, item_key) VALUES ($1, $2) ON CONFLICT DO NOTHING", [auth.sub, key]);
  } else {
    await db.query("DELETE FROM student_departure_items WHERE student_id = $1 AND item_key = $2", [auth.sub, key]);
  }
  return getDeparture(auth);
}

async function setDepartureDate(auth, value) {
  const day = value ? String(value).slice(0, 10) : null;
  if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw fail("Date invalide.");
  if (day) {
    const parsed = new Date(`${day}T12:00:00`);
    const max = new Date();
    max.setFullYear(max.getFullYear() + 2);
    if (Number.isNaN(parsed.getTime()) || parsed > max) throw fail("Choisissez une date dans les deux prochaines années.");
  }
  await db.query("UPDATE student_profiles SET departure_on = $2 WHERE user_id = $1", [auth.sub, day]);
  return getDeparture(auth);
}

// ── Reçu de paiement (PDF) ───────────────────────────────────────────────────
const LOGO_PATH = path.join(__dirname, "..", "..", "assets", "logo-sm-travel.png");
const PURPLE = "#4c1d95";
const SOFT = "#f3effc";
const GREY = "#64748b";
const DARK = "#0f172a";
const AGENCY = {
  company: "SM services & consulting",
  brand: "SM Edu Travel",
  address: "4 Bis Rue du Mali, 4e étage, bureau n°4, Jeanne d’Arc, Tunis 1002, Tunisie",
  phone: "+216 56 819 899",
  email: "contact@smedutravel.com",
  website: "www.smedutravel.com"
};
const METHODS = { CASH: "Espèces", TRANSFER: "Virement", CARD: "Carte bancaire", CHEQUE: "Chèque" };
const money = (value, currency) =>
  `${Number(value || 0).toLocaleString("fr-FR", { minimumFractionDigits: currency === "EUR" ? 2 : 3, maximumFractionDigits: currency === "EUR" ? 2 : 3 }).replace(/ | /g, " ")} ${currency === "EUR" ? "€" : "DT"}`;
const frDate = (value) => new Date(value).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });

// Le reçu d'un paiement de l'étudiant connecté (paiement actif, numéroté).
async function loadReceipt(auth, paymentId) {
  if (!/^[0-9a-f-]{36}$/i.test(String(paymentId))) throw fail("Reçu introuvable.", 404);
  const { rows } = await db.query(
    `SELECT p.id, p.tranche, p.amount, p.currency, p.method, p.reference, p.paid_at, p.receipt_number, p.status,
            u.prenom, u.nom, u.email, c.name AS country_name, pp.level_name,
            pp.tranche1_due, pp.tranche2_due,
            COALESCE((SELECT SUM(x.amount) FROM student_payments x WHERE x.plan_id = pp.id AND x.status = 'ACTIVE'), 0) AS paid_total
     FROM student_payments p
     JOIN payment_plans pp ON pp.id = p.plan_id
     JOIN users u ON u.id = p.student_id
     JOIN countries c ON c.id = pp.country_id
     WHERE p.id = $1 AND p.student_id = $2`,
    [paymentId, auth.sub]
  );
  const row = rows[0];
  if (!row || row.status !== "ACTIVE" || !row.receipt_number) throw fail("Reçu introuvable.", 404);
  return row;
}

async function renderReceipt(auth, paymentId, stream) {
  const r = await loadReceipt(auth, paymentId);
  const doc = new PDFDocument({ size: "A4", margin: 48, info: { Title: `Reçu ${r.receipt_number}`, Author: AGENCY.company } });
  doc.pipe(stream);
  const left = 48;
  const right = doc.page.width - 48;
  const width = right - left;

  try {
    doc.image(LOGO_PATH, left, 42, { width: 150 });
  } catch {
    doc.font("Helvetica-Bold").fontSize(20).fillColor(PURPLE).text(AGENCY.brand, left, 48);
  }
  doc.font("Helvetica-Bold").fontSize(24).fillColor(PURPLE).text("Reçu de paiement", left, 44, { width, align: "right" });
  doc.font("Helvetica").fontSize(10).fillColor(GREY).text(`N° ${r.receipt_number}`, left, 74, { width, align: "right" });
  doc.text(`Payé le ${frDate(r.paid_at)}`, left, 88, { width, align: "right" });
  doc.moveTo(left, 122).lineTo(right, 122).lineWidth(1.5).strokeColor(PURPLE).stroke();

  // Montant, en grand.
  doc.roundedRect(left, 146, width, 92, 10).fillColor(SOFT).fill();
  doc.font("Helvetica").fontSize(10).fillColor(GREY).text("Montant reçu", left + 20, 164);
  doc.font("Helvetica-Bold").fontSize(28).fillColor(PURPLE).text(money(r.amount, r.currency), left + 20, 180);
  doc.font("Helvetica").fontSize(10).fillColor(DARK).text(`${METHODS[r.method] || r.method}${r.reference ? ` (réf. ${r.reference})` : ""}`, left + 20, 180, { width: width - 40, align: "right" });

  // Détail.
  const rowsOut = [
    ["Reçu de", `${r.prenom || ""} ${r.nom || ""}`.trim()],
    ["E-mail", r.email || ""],
    ["Objet", `Tranche ${r.tranche} (${Number(r.tranche) === 1 ? "inscription" : "visa"}) : ${r.country_name}${r.level_name ? `, ${r.level_name}` : ""}`],
    ["Prix total du parcours", money(Number(r.tranche1_due) + Number(r.tranche2_due), r.currency)],
    ["Total déjà réglé", money(r.paid_total, r.currency)],
    ["Reste à payer", money(Math.max(0, Number(r.tranche1_due) + Number(r.tranche2_due) - Number(r.paid_total)), r.currency)]
  ];
  let y = 268;
  for (const [label, value] of rowsOut) {
    doc.font("Helvetica").fontSize(10).fillColor(GREY).text(label, left, y, { width: 170 });
    doc.font("Helvetica-Bold").fontSize(10.5).fillColor(DARK).text(value, left + 180, y, { width: width - 180 });
    y = Math.max(doc.y, y + 14) + 10;
    doc.moveTo(left, y - 5).lineTo(right, y - 5).lineWidth(0.5).strokeColor("#e2e8f0").stroke();
  }

  doc.font("Helvetica").fontSize(9).fillColor(GREY).text(
    "Ce reçu atteste la somme reçue par SM Edu Travel à la date indiquée. Conservez-le avec vos documents. Pour une facture, adressez-vous à votre conseiller(ère) commercial(e).",
    left, y + 14, { width }
  );
  doc.font("Helvetica").fontSize(8).fillColor(GREY).text(
    `${AGENCY.company} · ${AGENCY.brand} · ${AGENCY.address} · ${AGENCY.phone} · ${AGENCY.email} · ${AGENCY.website}`,
    left, doc.page.height - 72, { width, align: "center" }
  );
  doc.end();
  return r.receipt_number;
}

module.exports = { getDeparture, setDepartureItem, setDepartureDate, renderReceipt, DEPARTURE_ITEMS };
