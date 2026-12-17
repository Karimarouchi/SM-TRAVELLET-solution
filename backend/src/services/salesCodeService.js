const crypto = require("crypto");
const salesCodeRepo = require("../repositories/salesCodeRepository");
const countryRepo = require("../repositories/countryRepository");
const studentRepo = require("../repositories/studentRepository");
const commissionService = require("./commissionService");
const notificationService = require("./notificationService");
const whatsappService = require("./whatsappService");
const paymentService = require("./paymentService");
const env = require("../config/env");

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sans caractères ambigus (0/O, 1/I)

function fail(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function randomSuffix(length = 6) {
  let out = "";
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i += 1) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

function codeDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    code: row.code,
    countryId: row.country_id,
    countryName: row.country_name || null,
    prefillCurrentStudyLevel: row.prefill_current_study_level,
    prefillTargetLevel: row.prefill_target_level,
    prefillLevelId: row.prefill_level_id || null,
    prefillPhone: row.prefill_phone,
    paymentReceipt: row.payment_receipt || null,
    whatsappContactId: row.whatsapp_contact_id || null,
    whatsappContactLabel: row.whatsapp_contact_id
      ? row.whatsapp_profile_name || (row.whatsapp_phone ? `+${row.whatsapp_phone}` : "WhatsApp")
      : null,
    used: row.used,
    usedByStudentId: row.used_by_student_id,
    usedByName: row.used_by_prenom ? `${row.used_by_prenom} ${row.used_by_nom || ""}`.trim() : null,
    usedAt: row.used_at,
    expiresAt: row.expires_at,
    createdAt: row.created_at
  };
}

async function listForSales(salesId) {
  const rows = await salesCodeRepo.findBySales(salesId);
  return rows.map(codeDto);
}

// Prénom affichable dans « Bonjour … » : sans les caractères de mise en forme
// WhatsApp (* _ ~ `), et ignoré s'il ne contient aucune lettre (ex. « ~~ »).
function greetingName(raw) {
  const name = String(raw || "").replace(/[*_~`]/g, "").replace(/\s+/g, " ").trim();
  return /\p{L}/u.test(name) ? name : "";
}

// Message WhatsApp du code : le code seul sur sa ligne, en gras (*...* en
// syntaxe WhatsApp), pour qu'il soit lisible et facile à recopier.
function codeMessage(code, contactName) {
  const link = `${env.appPublicUrl}/app/#/register?code=${encodeURIComponent(code)}`;
  const name = greetingName(contactName);
  return [
    `Bonjour${name ? ` ${name}` : ""} 👋`,
    "",
    "Voici votre code d'inscription SM Edu Travel :",
    "",
    `🔑 *${code}*`,
    "",
    "👉 Créez votre compte ici, le code est déjà rempli :",
    link,
    "",
    "Ce code vous relie directement à votre conseiller."
  ].join("\n");
}

async function createCode(auth, payload) {
  const salesId = auth.sub;
  const levelId = String(payload.levelId || "").trim();
  if (levelId && !payload.countryId) throw fail("Choisissez le pays du niveau.", 400);

  // Contact WhatsApp choisi : uniquement parmi les conversations du sales.
  let contact = null;
  if (payload.whatsappContactId) {
    contact = await whatsappService.getAccessibleConversation(auth, payload.whatsappContactId);
  }
  const country = payload.countryId ? await countryRepo.findById(payload.countryId) : null;
  if (payload.countryId && !country) throw fail("Pays introuvable.", 404);
  if (country && !country.active) throw fail("Ce pays est désactivé.", 400);

  let levelName = null;
  if (country && levelId) {
    const levels = await require("./programmeService").levelsForCountry(country.id);
    const level = levels.find((item) => item.id === levelId);
    if (!level) throw fail("Ce niveau n'appartient pas à ce pays.", 400);
    levelName = level.name;
  }

  // Tranche 1 : encaissée seulement quand le tarif est déjà connu
  // (pays sans niveau, ou pays + niveau). Sinon l'étudiant choisit et le tarif suit.
  const payment = country ? await paymentService.prepareCodePayment(country.id, payload.payment, levelId || null) : null;
  if (country && levelId && !payment) throw fail("Ce niveau n'a pas encore de tarif.", 400);

  let expiresAt = null;
  if (payload.expiresAt) {
    const date = new Date(payload.expiresAt);
    if (Number.isNaN(date.getTime())) throw fail("Date d'expiration invalide.", 400);
    expiresAt = date;
  }

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = `SM-${randomSuffix(6)}`;
    if (await salesCodeRepo.findByCode(code)) continue; // collision, retry
    const row = await salesCodeRepo.create({
      code,
      salesId,
      countryId: country ? country.id : null,
      prefillCurrentStudyLevel: payload.prefillCurrentStudyLevel ? String(payload.prefillCurrentStudyLevel).trim() : null,
      prefillTargetLevel: levelName || (payload.prefillTargetLevel ? String(payload.prefillTargetLevel).trim() : null),
      prefillLevelId: levelId || null,
      prefillPhone: payload.prefillPhone ? String(payload.prefillPhone).trim() : contact ? `+${contact.phone}` : null,
      expiresAt,
      whatsappContactId: contact?.id,
      payment
    });
    await paymentService.notifyCodeDiscount(auth, { code: row.code, countryName: country?.name, phone: row.prefill_phone }, payment);
    const dto = codeDto({
      ...row,
      country_name: country ? country.name : null,
      whatsapp_phone: contact?.phone,
      whatsapp_profile_name: contact?.profile_name
    });
    if (!contact) return dto;

    // Envoi automatique du code dans la conversation WhatsApp. Le code reste
    // créé même si l'envoi échoue (fenêtre de 24 h fermée, WhatsApp non
    // configuré...) : le sales en est informé et peut le transmettre autrement.
    const contactName = contact.student_prenom || contact.profile_name || "";
    try {
      await whatsappService.sendText(auth, contact.id, codeMessage(row.code, contactName));
      return { ...dto, whatsappSent: true };
    } catch (error) {
      return { ...dto, whatsappSent: false, whatsappError: error.message };
    }
  }
  throw fail("Impossible de générer un code unique, réessayez.", 500);
}

// Vérifie qu'un code est utilisable AVANT de créer le compte étudiant, pour
// ne jamais rejeter l'inscription après coup (compte déjà créé).
// Vérification en direct du code pendant l'inscription (page publique). Ne dit que l'essentiel :
// code valide (avec le prénom du conseiller, pour accueillir l'étudiant) ou la raison du refus.
// Les essais faux sont limités par adresse (voir la route).
async function checkCode(rawCode) {
  const code = String(rawCode || "").trim().toUpperCase();
  const pattern = new RegExp(`^SM-[${ALPHABET}]{6}$`);
  if (!pattern.test(code)) return { valid: false, reason: "unknown", message: "Ce code n'existe pas." };
  const existing = await salesCodeRepo.findByCode(code);
  if (!existing) return { valid: false, reason: "unknown", message: "Ce code n'existe pas." };
  if (existing.used) return { valid: false, reason: "used", message: "Ce code a déjà été utilisé." };
  if (existing.expires_at && new Date(existing.expires_at) <= new Date()) return { valid: false, reason: "expired", message: "Ce code a expiré : demandez-en un nouveau à votre conseiller(ère)." };
  const advisor = existing.sales_id ? await require("../repositories/userRepository").findById(existing.sales_id) : null;
  return { valid: true, advisorFirstName: advisor?.prenom ? String(advisor.prenom).trim() : null };
}

async function assertCodeUsable(rawCode) {
  if (!rawCode) return;
  const code = String(rawCode).trim().toUpperCase();
  if (!code) return;
  const existing = await salesCodeRepo.findByCode(code);
  if (!existing) throw fail("Code invalide.", 400);
  if (existing.used) throw fail("Ce code a déjà été utilisé.", 400);
  if (existing.expires_at && new Date(existing.expires_at) <= new Date()) throw fail("Ce code a expiré.", 400);
}

// Appelé après création du compte si un salesCode est fourni. Consomme le
// code de façon atomique puis applique pays/pré-remplissage + attribution
// Sales. Le compte étant déjà créé, une éventuelle course (code pris entre
// la vérification et ici) ne fait pas échouer l'inscription : elle se
// contente de ne rien appliquer.
async function applyCodeToNewStudent(userId, rawCode) {
  if (!rawCode) return null;
  const code = String(rawCode).trim().toUpperCase();
  if (!code) return null;

  const claimed = await salesCodeRepo.claim(code, userId);
  if (!claimed) return null;

  const country = claimed.country_id ? await countryRepo.findById(claimed.country_id) : null;
  await studentRepo.applyActivationCode(userId, {
    activationCodeId: claimed.id,
    assignedSalesId: claimed.sales_id,
    preferredCountries: country ? [country.name] : [],
    currentStudyLevel: claimed.prefill_current_study_level,
    targetLevel: claimed.prefill_target_level,
    targetLevelId: claimed.prefill_level_id,
    phone: claimed.prefill_phone
  });
  await notificationService.notifyStudentAssigned(claimed.sales_id, userId);
  await paymentService.applyCodePayment(userId, claimed).catch(() => undefined);
  if (claimed.whatsapp_contact_id) {
    await whatsappService.attachStudentFromCode(claimed.whatsapp_contact_id, userId);
  }

  if (claimed.country_id && claimed.sales_id) {
    await commissionService.awardCommission({
      userId: claimed.sales_id,
      studentId: userId,
      countryId: claimed.country_id,
      role: "SALES",
      stage: "CODE_CLAIMED"
    });
  }

  return claimed;
}

module.exports = { checkCode,
  listForSales,
  createCode,
  assertCodeUsable,
  applyCodeToNewStudent
};
