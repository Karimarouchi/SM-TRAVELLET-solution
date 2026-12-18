const { normalizeGovernorate } = require("../config/governorates");
const fs = require("fs");
const path = require("path");
const students = require("../repositories/studentRepository");
const users = require("../repositories/userRepository");
const sales = require("../repositories/salesRepository");
const settings = require("../repositories/settingsRepository");
const { studentProfileDto, userDto, formatPgDate, lockedFieldsFromRow } = require("../dto/userDto");
const { canAccessStudent, authRoles } = require("../security/rbac");
const profileChanges = require("../repositories/profileChangeRepository");
const leaveCover = require("./leaveCover");
const { canViewStudent } = require("../security/studentView");
const countryUniversityService = require("./countryUniversityService");
const notificationService = require("./notificationService");
const autoAssign = require("./autoAssignService");
const passport = require("./passport");
const intakes = require("./intakes");
const whatsappService = require("./whatsappService");
const { normalizePhone } = whatsappService;

const AVATAR_DIR = path.join(__dirname, "../../uploads/avatars");
const MAX_AVATAR_BYTES = 600 * 1024;

const FRENCH_TESTS = [
  "TCF Tout Public / TCF TP",
  "TCF sur ordinateur / TCF SO",
  "TCF pour la DAP",
  "DELF A1",
  "DELF A2",
  "DELF B1",
  "DELF B2",
  "DALF C1",
  "DALF C2",
  "TEF",
  "Aucun test",
  "Test prévu / inscription en cours",
  "Autre"
];
// Tests proposés pour les langues supplémentaires (même fin de liste que le français et l'anglais).
const EXTRA_TESTS = {
  german: {
    label: "Allemand",
    adjective: "d’allemand",
    tests: ["Goethe-Zertifikat A1", "Goethe-Zertifikat A2", "Goethe-Zertifikat B1", "Goethe-Zertifikat B2", "Goethe-Zertifikat C1", "Goethe-Zertifikat C2", "TestDaF", "DSH", "telc Deutsch B1", "telc Deutsch B2", "TestAS", "ÖSD", "Aucun test", "Test prévu / inscription en cours", "Autre"]
  },
  italian: {
    label: "Italien",
    adjective: "d’italien",
    tests: ["CILS B1", "CILS B2", "CILS C1", "CILS C2", "CELI A2", "CELI B1", "CELI B2", "CELI C1", "CELI C2", "PLIDA B1", "PLIDA B2", "PLIDA C1", "PLIDA C2", "Aucun test", "Test prévu / inscription en cours", "Autre"]
  },
  spanish: {
    label: "Espagnol",
    adjective: "d’espagnol",
    tests: ["DELE A1", "DELE A2", "DELE B1", "DELE B2", "DELE C1", "DELE C2", "SIELE", "Aucun test", "Test prévu / inscription en cours", "Autre"]
  }
};

const ENGLISH_TESTS = [
  "IELTS Academic",
  "IELTS General Training",
  "IELTS for UKVI Academic",
  "IELTS for UKVI General Training",
  "IELTS Life Skills A1",
  "IELTS Life Skills B1",
  "TOEFL iBT",
  "Cambridge B2 First / FCE",
  "Cambridge C1 Advanced / CAE",
  "Cambridge C2 Proficiency / CPE",
  "Cambridge B1 Preliminary / PET",
  "Cambridge A2 Key / KET",
  "PTE Academic",
  "Duolingo English Test",
  "Aucun test",
  "Test prévu / inscription en cours",
  "Autre"
];

function required(value, label) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return `${label} est obligatoire.`;
  }
  return null;
}

// Numéro et date d'expiration : lus seulement si l'étudiant a un passeport. La
// présence est exigée dans saveOnboarding (première fin d'onboarding), ici on
// vérifie le FORMAT de ce qui est fourni.
function validatePassport(body) {
  if (body.hasPassport !== true) return { passportNumber: "", passportExpiresOn: "" };
  const fail = (message) => {
    const error = new Error(message);
    error.status = 400;
    return error;
  };
  const number = passport.normalizePassportNumber(body.passportNumber);
  if (number && !passport.isValidPassportNumber(number)) {
    throw fail("Le numéro de passeport doit contenir 5 à 20 lettres ou chiffres.");
  }
  const rawExpiry = String(body.passportExpiresOn || "").trim();
  if (rawExpiry) {
    const expiry = passport.parseExpiry(rawExpiry);
    if (!expiry || !passport.isPlausibleExpiry(expiry)) throw fail("La date d'expiration du passeport est invalide.");
  }
  return { passportNumber: number, passportExpiresOn: rawExpiry };
}

// Le genre est obligatoire à la première fin d'onboarding ; les profils existants ne sont pas bloqués.
function validateOnboarding(body, { genderRequired = true } = {}) {
  const preferredCountries = Array.isArray(body.preferredCountries)
    ? body.preferredCountries.map((item) => String(item).trim()).filter(Boolean)
    : String(body.preferredCountries || "").split(",").map((item) => item.trim()).filter(Boolean);

  const errors = [
    !genderRequired || ["MALE", "FEMALE"].includes(String(body.gender || "").toUpperCase()) ? null : "Le genre est obligatoire (Homme ou Femme).",
    required(body.nationality, "La nationalité"),
    required(body.residenceCountry, "Le pays de résidence"),
    required(body.city, "La ville"),
    !genderRequired || String(body.residenceCountry || "").trim().toLowerCase() !== "tunisie" || normalizeGovernorate(body.governorate) ? null : "Le gouvernorat est obligatoire pour une résidence en Tunisie.",
    required(body.currentStudyLevel, "Le niveau d’études actuel"),
    required(body.lastDiploma, "Le dernier diplôme"),
    required(body.studyField, "Le domaine d’études"),
    preferredCountries.length ? null : "Choisissez un pays.",
    required(body.annualBudget, "Le budget annuel estimé"),
    required(body.fundingMode, "Le mode de financement"),
    required(body.languageLevelFrench, "Le niveau de français"),
    required(body.languageLevelEnglish, "Le niveau d’anglais"),
    body.hasPassport === true || body.hasPassport === false ? null : "Indiquez si le passeport est disponible.",
    body.visaAlreadyRequested === true || body.visaAlreadyRequested === false
      ? null
      : "Indiquez si un visa a déjà été demandé."
  ].filter(Boolean);

  if (errors.length) {
    const error = new Error(errors[0]);
    error.status = 400;
    throw error;
  }

  // Le téléphone est saisi à l'inscription : l'onboarding ne le demande plus,
  // il n'est validé ici que s'il est fourni.
  const phoneDigits = String(body.phone || "").replace(/\D/g, "");
  if (body.phone && (phoneDigits.length < 8 || phoneDigits.length > 15)) {
    const error = new Error("Le numéro de téléphone doit contenir entre 8 et 15 chiffres.");
    error.status = 400;
    throw error;
  }

  const city = String(body.city || "").trim();
  if (!/^[\p{L}][\p{L} .'-]{1,49}$/u.test(city)) {
    const error = new Error("La ville ne doit contenir que des lettres.");
    error.status = 400;
    throw error;
  }

  const budget = Number(body.annualBudget);
  if (!Number.isFinite(budget) || budget < 500 || budget > 200000) {
    const error = new Error("Le budget annuel doit être compris entre 500 et 200 000 €.");
    error.status = 400;
    throw error;
  }

  const cefr = ["A1", "A2", "B1", "B2", "C1", "C2"];
  const french = String(body.languageLevelFrench || "").trim();
  const english = String(body.languageLevelEnglish || "").trim();
  if (!cefr.includes(french) || !cefr.includes(english)) {
    const error = new Error("Les niveaux de français et d’anglais doivent être entre A1 et C2.");
    error.status = 400;
    throw error;
  }

  // Allemand, italien, espagnol : facultatifs (vide = aucun niveau), sinon A1 à C2.
  const extraLevels = {};
  for (const [key, label] of [["languageLevelGerman", "allemand"], ["languageLevelItalian", "italien"], ["languageLevelSpanish", "espagnol"]]) {
    const value = String(body[key] || "").trim();
    if (value && !cefr.includes(value)) {
      const error = new Error(`Le niveau d’${label === "allemand" ? "allemand" : label} doit être entre A1 et C2.`);
      error.status = 400;
      throw error;
    }
    extraLevels[key] = value;
  }

  const hasLanguageTest = Boolean(body.hasLanguageTest);
  const langs = Array.isArray(body.languageTestLangs)
    ? body.languageTestLangs.filter((item) => item === "french" || item === "english" || Object.prototype.hasOwnProperty.call(EXTRA_TESTS, item))
    : [];
  const languageTestFrench = String(body.languageTestFrench || "").trim();
  const languageTestEnglish = String(body.languageTestEnglish || "").trim();
  const languageTestFrenchOther = String(body.languageTestFrenchOther || "").trim();
  const languageTestEnglishOther = String(body.languageTestEnglishOther || "").trim();

  if (hasLanguageTest) {
    if (!langs.length) {
      const error = new Error("Choisissez la ou les langues du test.");
      error.status = 400;
      throw error;
    }
    if (langs.includes("french") && !FRENCH_TESTS.includes(languageTestFrench)) {
      const error = new Error("Choisissez le test de français.");
      error.status = 400;
      throw error;
    }
    if (langs.includes("english") && !ENGLISH_TESTS.includes(languageTestEnglish)) {
      const error = new Error("Choisissez le test d’anglais.");
      error.status = 400;
      throw error;
    }
    if (languageTestFrench === "Autre" && languageTestFrenchOther.length < 2) {
      const error = new Error("Précisez le test de français.");
      error.status = 400;
      throw error;
    }
    if (languageTestEnglish === "Autre" && languageTestEnglishOther.length < 2) {
      const error = new Error("Précisez le test d’anglais.");
      error.status = 400;
      throw error;
    }
  }

  // Allemand / italien / espagnol : seuls ceux cochés sont gardés, avec leur test.
  const languageTestsExtra = {};
  for (const [lang, config] of Object.entries(EXTRA_TESTS)) {
    if (!hasLanguageTest || !langs.includes(lang)) continue;
    const raw = (body.languageTestsExtra && body.languageTestsExtra[lang]) || {};
    const test = String(raw.test || "").trim();
    const other = String(raw.other || "").trim();
    if (!config.tests.includes(test)) {
      const error = new Error(`Choisissez le test ${config.adjective}.`);
      error.status = 400;
      throw error;
    }
    if (test === "Autre" && other.length < 2) {
      const error = new Error(`Précisez le test ${config.adjective}.`);
      error.status = 400;
      throw error;
    }
    languageTestsExtra[lang] = { test, other: test === "Autre" ? other.slice(0, 120) : "" };
  }

  const frenchTestLabel = languageTestFrench === "Autre" ? languageTestFrenchOther : languageTestFrench;
  const englishTestLabel = languageTestEnglish === "Autre" ? languageTestEnglishOther : languageTestEnglish;
  const languageTest = hasLanguageTest
    ? [
        langs.includes("french") && frenchTestLabel ? `Français: ${frenchTestLabel}` : "",
        langs.includes("english") && englishTestLabel ? `Anglais: ${englishTestLabel}` : "",
        ...Object.entries(languageTestsExtra).map(([lang, value]) => `${EXTRA_TESTS[lang].label}: ${value.test === "Autre" ? value.other : value.test}`)
      ].filter(Boolean).join(" | ")
    : "";

  let diplomaYear = null;
  if (body.diplomaYear) {
    diplomaYear = Number(body.diplomaYear);
    if (!Number.isInteger(diplomaYear) || diplomaYear < 1980 || diplomaYear > new Date().getFullYear() + 1) {
      const error = new Error("L’année d’obtention du diplôme est invalide.");
      error.status = 400;
      throw error;
    }
  }

  return {
    phone: body.phone ? String(body.phone).trim() : "",
    gender: ["MALE", "FEMALE"].includes(String(body.gender || "").toUpperCase()) ? String(body.gender).toUpperCase() : "",
    nationality: String(body.nationality).trim(),
    residenceCountry: String(body.residenceCountry).trim(),
    city: String(body.city).trim(),
    governorate: normalizeGovernorate(body.governorate),
    currentStudyLevel: String(body.currentStudyLevel).trim(),
    lastDiploma: String(body.lastDiploma).trim(),
    studyField: String(body.studyField).trim(),
    currentInstitution: String(body.currentInstitution || "").trim(),
    diplomaYear,
    preferredCountries,
    preferredCity: String(body.preferredCity || "").trim(),
    targetLevel: String(body.targetLevel || "").trim(),
    targetLevelId: String(body.targetLevelId || "").trim(),
    targetField: String(body.targetField || "").trim(),
    // Session de départ : choisie uniquement par le conseiller ou l'admin (voir staffUpdateProfile).
    targetIntake: null,
    targetUniversity: body.targetUniversity
      ? countryUniversityService.sanitizeName(String(body.targetUniversity || "").trim())
      : "",
    annualBudget: budget,
    fundingMode: String(body.fundingMode).trim(),
    languageLevel: `Français ${french} / Anglais ${english}`,
    languageLevelFrench: french,
    languageLevelEnglish: english,
    ...extraLevels,
    languageTest,
    languageTestFrench: hasLanguageTest && langs.includes("french") ? languageTestFrench : "",
    languageTestEnglish: hasLanguageTest && langs.includes("english") ? languageTestEnglish : "",
    languageTestFrenchOther: languageTestFrench === "Autre" ? languageTestFrenchOther : "",
    languageTestEnglishOther: languageTestEnglish === "Autre" ? languageTestEnglishOther : "",
    languageTestsExtra,
    hasPassport: Boolean(body.hasPassport),
    ...validatePassport(body),
    visaAlreadyRequested: Boolean(body.visaAlreadyRequested),
    availableDocuments: String(body.availableDocuments || "").trim()
  };
}

function isAdultEnough(dateNaissance) {
  const birth = new Date(dateNaissance);
  if (Number.isNaN(birth.getTime())) return false;
  const limit = new Date();
  limit.setFullYear(limit.getFullYear() - 16);
  return birth <= limit;
}

async function updateIdentity(userId, body) {
  const prenom = String(body.prenom || "").trim();
  const nom = String(body.nom || "").trim();
  const dateNaissance = String(body.dateNaissance || "").trim();
  if (prenom.length < 2 || prenom.length > 40) {
    const error = new Error("Le prénom doit contenir entre 2 et 40 caractères.");
    error.status = 400;
    throw error;
  }
  if (nom.length < 2 || nom.length > 40) {
    const error = new Error("Le nom doit contenir entre 2 et 40 caractères.");
    error.status = 400;
    throw error;
  }
  if (!isAdultEnough(dateNaissance)) {
    const error = new Error("Vous devez avoir au moins 16 ans.");
    error.status = 400;
    throw error;
  }
  const user = await users.updateIdentity(userId, { prenom, nom, dateNaissance });
  const profile = studentProfileDto(await students.ensureProfile(userId));
  return { user: userDto(user, { onboardingCompleted: profile.onboardingCompleted }), profile };
}

async function saveAvatar(userId, dataUrl) {
  const match = String(dataUrl || "").match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    const error = new Error("Envoie une photo JPG, PNG ou WEBP.");
    error.status = 400;
    throw error;
  }
  const buffer = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  if (!buffer.length) {
    const error = new Error("La photo est vide.");
    error.status = 400;
    throw error;
  }
  if (buffer.length > MAX_AVATAR_BYTES) {
    const error = new Error("La photo ne peut pas dépasser 600 Ko.");
    error.status = 400;
    throw error;
  }
  fs.mkdirSync(AVATAR_DIR, { recursive: true });
  const filename = `${userId}.jpg`;
  fs.writeFileSync(path.join(AVATAR_DIR, filename), buffer);
  const avatarUrl = `/uploads/avatars/${filename}`;
  const user = await users.updateAvatar(userId, avatarUrl);
  const profile = studentProfileDto(await students.ensureProfile(userId));
  const dto = userDto(user, { onboardingCompleted: profile.onboardingCompleted });
  dto.avatarUrl = `${avatarUrl}?t=${Date.now()}`;
  return { user: dto, profile };
}

async function getMine(userId) {
  const user = await users.findById(userId);
  const profile = studentProfileDto(await students.ensureProfile(userId));
  return { user: userDto(user, { onboardingCompleted: profile.onboardingCompleted }), profile };
}

async function saveOnboarding(userId, body) {
  const account = await users.findById(userId);
  if (account && account.email_verified === false) {
    const error = new Error("Vérifiez votre adresse email avant de compléter votre dossier.");
    error.status = 403;
    throw error;
  }
  const existingRow = await students.ensureProfile(userId);
  const fields = validateOnboarding(body, { genderRequired: !existingRow.onboarding_completed });
  // L'étudiant ne change pas sa session : on garde celle fixée par le conseiller / l'admin.
  fields.targetIntake = existingRow.target_intake || null;
  const locked = lockedFieldsFromRow(existingRow);

  // Passeport : obligatoire à la PREMIÈRE fin d'onboarding. Les étudiants déjà
  // inscrits (avant cette règle) ne sont pas bloqués quand ils modifient leur
  // profil : leurs valeurs existantes sont conservées si le formulaire ne les
  // renvoie pas.
  const firstOnboarding = !existingRow.onboarding_completed;
  if (fields.hasPassport && firstOnboarding && (!fields.passportNumber || !fields.passportExpiresOn)) {
    const error = new Error("Indiquez le numéro de votre passeport et sa date d'expiration.");
    error.status = 400;
    throw error;
  }
  if (fields.hasPassport) {
    if (!fields.passportNumber) fields.passportNumber = existingRow.passport_number || "";
    if (!fields.passportExpiresOn) fields.passportExpiresOn = passport.formatExpiry(existingRow.passport_expires_on);
  }
  const previousExpiry = passport.formatExpiry(existingRow.passport_expires_on);

  // Un champ pré-rempli par un code Sales ne peut pas être modifié par
  // l'étudiant, même si la requête tente de le changer (défense côté
  // serveur, indépendante du verrouillage visuel côté frontend).
  if (locked.includes("preferredCountries")) fields.preferredCountries = existingRow.preferred_countries || [];
  if (locked.includes("currentStudyLevel")) fields.currentStudyLevel = existingRow.current_study_level || "";
  if (locked.includes("targetLevel")) {
    fields.targetLevel = existingRow.target_level || "";
    fields.targetLevelId = existingRow.target_level_id || "";
  }
  if (locked.includes("phone") || !fields.phone) fields.phone = existingRow.phone || "";

  // Après l'onboarding, seul le conseiller change le pays et le niveau.
  // Au premier enregistrement : un seul pays, et un niveau de ce pays s'il en a.
  const countryRepo = require("../repositories/countryRepository");
  const programmeService = require("./programmeService");
  if (existingRow.onboarding_completed) {
    fields.preferredCountries = existingRow.preferred_countries || [];
    fields.targetLevel = existingRow.target_level || "";
    fields.targetLevelId = existingRow.target_level_id || "";
  } else if (fields.preferredCountries.length !== 1) {
    const error = new Error("Choisissez un seul pays.");
    error.status = 400;
    throw error;
  } else {
    const country = await countryRepo.findByNameCaseInsensitive(fields.preferredCountries[0]);
    if (!country) {
      const error = new Error("Pays introuvable.");
      error.status = 400;
      throw error;
    }
    const levels = await programmeService.levelsForCountry(country.id);
    if (levels.length && !locked.includes("targetLevel")) {
      const level = levels.find((item) => item.id === fields.targetLevelId) || levels.find((item) => item.name === fields.targetLevel);
      if (!level) {
        const error = new Error("Choisissez un niveau de ce pays.");
        error.status = 400;
        throw error;
      }
      fields.targetLevel = level.name;
      fields.targetLevelId = level.id;
    }
    if (!levels.length && !locked.includes("targetLevel")) {
      fields.targetLevel = "";
      fields.targetLevelId = "";
    }
  }

  // Un numéro n'appartient qu'à un seul étudiant. Vérifié seulement quand il
  // change : un doublon ancien déjà en base ne bloque pas les autres champs.
  const phoneChanged = normalizePhone(fields.phone) !== normalizePhone(existingRow.phone);
  if (phoneChanged && fields.phone && (await students.findStudentIdByPhone(normalizePhone(fields.phone), userId))) {
    const error = new Error("Ce numéro de téléphone est déjà utilisé par un autre compte.");
    error.status = 409;
    throw error;
  }

  let profile = studentProfileDto(await students.updateOnboarding(userId, fields));
  if (fields.gender) profile = studentProfileDto(await students.setGender(userId, fields.gender));
  if (fields.governorate || String(fields.residenceCountry).trim().toLowerCase() !== "tunisie") profile = studentProfileDto(await students.setGovernorate(userId, fields.governorate));
  if (firstOnboarding && fields.preferredCountries.length === 1) {
    const chosen = await countryRepo.findByNameCaseInsensitive(fields.preferredCountries[0]);
    if (chosen) {
      await require("./paymentService").ensurePlanForChoice(userId, chosen.id, fields.targetLevelId || null).catch(() => undefined);
      if (existingRow.activation_code_id && !existingRow.code_country_id && profile.assignedSalesId) {
        await require("./commissionService")
          .awardCommission({
            userId: profile.assignedSalesId,
            studentId: userId,
            countryId: chosen.id,
            role: "SALES",
            stage: "CODE_CLAIMED"
          })
          .catch(() => undefined);
      }
    }
  }
  if (!profile.assignedSalesId && (await settings.isAutoAssignEnabled())) {
    // Pourcentages si le mode est activé dans Paramètres, sinon le moins chargé.
    const salesId = await autoAssign.pickOrFallback("students", () => sales.findLeastLoadedActive());
    if (salesId) {
      profile = studentProfileDto(await students.assignSales(userId, salesId));
      await notificationService.notifyStudentAssigned(salesId, userId);
    }
  }
  if (phoneChanged) await whatsappService.linkStudentByPhone(userId, fields.phone);

  // Réunion d'orientation dans tous les cas : l'université écrite dans la fiche n'est qu'une proposition,
  // que le Gestionnaire de dossiers valide, change ou complète pendant la réunion.
  if (firstOnboarding) {
    await require("./studentInterviewService").startOrientation(userId).catch((err) => {
      require("../logger").error("Entretien d'orientation non créé à l'onboarding", { userId, message: err.message });
    });
  }

  // Passeport à renouveler (expiré ou < 24 mois) : l'admin et le conseiller déjà
  // en charge sont prévenus, une seule fois par date saisie. Un conseiller
  // attribué à l'instant (auto-attribution) l'apprend via sa notification
  // d'attribution.
  if (fields.hasPassport && fields.passportExpiresOn && fields.passportExpiresOn !== previousExpiry) {
    await notificationService.notifyPassportRisk(userId, { admins: true, salesId: existingRow.assigned_sales_id || null });
  }
  return { profile, onboardingCompleted: true, assignedSalesId: profile.assignedSalesId || null };
}

function normalizePagination(query) {
  const page = Math.max(1, Number.parseInt(query?.page, 10) || 1);
  const pageSize = Math.min(1000, Math.max(1, Number.parseInt(query?.pageSize, 10) || 50));
  const search = String(query?.search || "").trim();
  return { page, pageSize, search };
}

async function listStudents(auth, query) {
  const pagination = normalizePagination(query);
  let result;
  if (auth.role === "ADMIN") {
    result = await students.listAll(pagination);
  } else if (auth.role === "SALES") {
    result = await students.listForSales(auth.sub, pagination);
  } else {
    const error = new Error("Accès refusé.");
    error.status = 403;
    throw error;
  }
  return {
    students: result.rows.map(mapListRow),
    total: result.total,
    page: pagination.page,
    pageSize: pagination.pageSize
  };
}

function mapListRow(row) {
  return {
    id: row.id,
    prenom: row.prenom,
    nom: row.nom,
    email: row.email,
    dateNaissance: formatPgDate(row.date_naissance),
    onboardingCompleted: Boolean(row.onboarding_completed),
    assignedSalesId: row.assigned_sales_id || null,
    coverOwnerName: row.cover_owner_name || null,
    residenceCountry: row.residence_country || "",
    preferredCountries: row.preferred_countries || [],
    targetField: row.target_field || "",
    phone: row.phone || "",
    city: row.city || "",
    currentStudyLevel: row.current_study_level || "",
    avatarUrl: row.avatar_url || ""
  };
}

async function assignSales(auth, studentId, salesId) {
  if (auth.role !== "ADMIN") {
    const error = new Error("Seul un administrateur peut réaffecter un étudiant.");
    error.status = 403;
    throw error;
  }
  const student = await users.findById(studentId);
  if (!student || student.role !== "STUDENT") {
    const error = new Error("Étudiant introuvable.");
    error.status = 404;
    throw error;
  }
  let nextSalesId = null;
  if (salesId) {
    const salesUser = await users.findById(salesId);
    if (!salesUser || salesUser.role !== "SALES") {
      const error = new Error("Conseiller introuvable.");
      error.status = 404;
      throw error;
    }
    nextSalesId = salesUser.id;
  }
  const previous = await students.ensureProfile(studentId);
  const profile = studentProfileDto(await students.assignSales(studentId, nextSalesId));
  if (nextSalesId && nextSalesId !== previous.assigned_sales_id) {
    await notificationService.notifyStudentAssigned(nextSalesId, studentId);
  }
  return { studentId, assignedSalesId: profile.assignedSalesId };
}

async function getDetail(auth, studentUserId) {
  const student = await users.findById(studentUserId);
  if (!student || student.role !== "STUDENT") {
    const error = new Error("Étudiant introuvable.");
    error.status = 404;
    throw error;
  }
  const row = await students.findByUserId(studentUserId);
  if (!(await canViewStudent(auth, studentUserId, row?.assigned_sales_id))) {
    const error = new Error("Vous n’avez pas accès à ce dossier.");
    error.status = 403;
    throw error;
  }
  const profile = studentProfileDto(row);
  if (profile.assignedSalesId) {
    const advisor = await users.findById(profile.assignedSalesId);
    if (advisor) {
      profile.assignedSalesName = `${advisor.prenom} ${advisor.nom}`.trim();
      // Contact du conseiller, affiché dans l'en-tête de la fiche (équipe en charge).
      profile.assignedSalesEmail = advisor.email || null;
      profile.assignedSalesPhone = (await sales.findByUserId(advisor.id))?.phone || null;
    }
  }
  // Dossier confié au conseiller connecté pendant le congé de son conseiller.
  profile.coverOwnerName = leaveCover.covers(auth, profile.assignedSalesId, studentUserId, "SALES") ? profile.assignedSalesName || null : null;
  return { user: userDto(student, { onboardingCompleted: profile.onboardingCompleted }), profile };
}

async function assertCanView(auth, studentUserId) {
  const profile = await students.ensureProfile(studentUserId);
  if (!canAccessStudent(auth, studentUserId, profile.assigned_sales_id)) {
    const error = new Error("Vous n’avez pas accès à ce dossier.");
    error.status = 403;
    throw error;
  }
  return profile;
}

// Colonnes de student_profiles modifiables par l'équipe (clé reçue → colonne, libellé de l'historique).
const STAFF_EDITABLE_PROFILE = {
  phone: ["phone", "Téléphone"], nationality: ["nationality", "Nationalité"], residenceCountry: ["residence_country", "Pays de résidence"], city: ["city", "Ville"],
  currentStudyLevel: ["current_study_level", "Niveau actuel"], lastDiploma: ["last_diploma", "Dernier diplôme"], studyField: ["study_field", "Filière actuelle"],
  currentInstitution: ["current_institution", "Établissement actuel"], preferredCity: ["preferred_city", "Ville souhaitée"], targetField: ["target_field", "Formation visée"],
  targetUniversity: ["target_university", "Université visée"], fundingMode: ["funding_mode", "Financement"]
};
const GENDER_LABEL = { MALE: "Homme", FEMALE: "Femme" };

// Qui peut modifier la fiche : l'admin, le conseiller de l'étudiant (ou son remplaçant pendant un congé)
// et le Gestionnaire de dossiers qui suit l'étudiant (candidature ou entretien d'orientation).
async function assertCanEdit(auth, studentId, action) {
  const roles = authRoles(auth);
  if (!roles.some((role) => ["ADMIN", "SALES", "RDV"].includes(role))) {
    const error = new Error(`Seuls l'administrateur, le conseiller et le Gestionnaire de dossiers peuvent ${action}.`);
    error.status = 403;
    throw error;
  }
  const profile = await students.ensureProfile(studentId);
  if (!(await canViewStudent(auth, studentId, profile.assigned_sales_id))) {
    const error = new Error("Vous n’avez pas accès à ce dossier.");
    error.status = 403;
    throw error;
  }
  return profile;
}

// Rôle enregistré dans l'historique (celui avec lequel la personne agit sur ce dossier).
function actingRole(auth) {
  const roles = authRoles(auth);
  return roles.includes("ADMIN") ? "ADMIN" : roles.includes("SALES") ? "SALES" : roles.includes("RDV") ? "RDV" : auth.role;
}

// Correction de la fiche d'un étudiant par l'équipe : identité, email, coordonnées, études et projet.
// Le téléphone ne se change que par l'étudiant lui-même ou par l'admin (il relie aussi WhatsApp).
async function staffUpdateProfile(auth, studentId, body) {
  const before = await assertCanEdit(auth, studentId, "modifier la fiche");
  const user = await users.findById(studentId);
  if (!user || user.role !== "STUDENT") {
    const error = new Error("Étudiant introuvable.");
    error.status = 404;
    throw error;
  }
  const fail = (message, status = 400) => { const error = new Error(message); error.status = status; return error; };
  const has = (key) => Object.prototype.hasOwnProperty.call(body, key);
  const isAdmin = authRoles(auth).includes("ADMIN");
  if (has("phone") && String(body.phone ?? "").trim() !== String(before.phone || "").trim() && !isAdmin) {
    throw fail("Seul l'étudiant (depuis son espace) ou l'administrateur peut changer le numéro de téléphone.", 403);
  }

  const prenom = has("prenom") ? String(body.prenom || "").trim() : user.prenom;
  const nom = has("nom") ? String(body.nom || "").trim() : user.nom;
  if (prenom.length < 2 || prenom.length > 40) throw fail("Le prénom doit contenir entre 2 et 40 caractères.");
  if (nom.length < 2 || nom.length > 40) throw fail("Le nom doit contenir entre 2 et 40 caractères.");
  const oldBirth = require("../dto/userDto").formatPgDate(user.date_naissance);
  let dateNaissance = oldBirth;
  if (has("dateNaissance")) {
    dateNaissance = String(body.dateNaissance || "").trim();
    if (!isAdultEnough(dateNaissance)) throw fail("L'étudiant doit avoir au moins 16 ans.");
  }
  let newEmail = null;
  if (has("email")) {
    const email = String(body.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw fail("Adresse e-mail invalide.");
    if (email !== String(user.email).toLowerCase()) {
      const taken = await users.findByEmail(email);
      if (taken && taken.id !== studentId) throw fail("Cette adresse e-mail est déjà utilisée par un autre compte.");
      newEmail = email;
    }
  }

  const changes = [
    { label: "Prénom", oldValue: user.prenom, newValue: prenom },
    { label: "Nom", oldValue: user.nom, newValue: nom },
    { label: "Date de naissance", oldValue: oldBirth, newValue: dateNaissance }
  ];
  if (newEmail) changes.push({ label: "E-mail", oldValue: user.email, newValue: newEmail });

  const sets = [];
  const values = [studentId];
  for (const [key, [column, label]] of Object.entries(STAFF_EDITABLE_PROFILE)) {
    if (!has(key)) continue;
    const value = String(body[key] ?? "").trim() || null;
    values.push(value);
    sets.push(`${column} = $${values.length}`);
    changes.push({ label, oldValue: before[column], newValue: value });
  }
  // Session de départ : une des 4 prochaines sessions (on peut aussi renvoyer la valeur actuelle sans la changer).
  if (has("targetIntake")) {
    const intake = String(body.targetIntake || "").trim();
    const current = before.target_intake || "";
    if (intake !== current && !intakes.isSelectable(intake)) throw fail("Choisissez une session de départ dans la liste.");
    values.push(intake || null);
    sets.push(`target_intake = $${values.length}`);
    changes.push({ label: "Session de départ", oldValue: current, newValue: intake });
  }
  if (has("governorate")) {
    const raw = String(body.governorate || "").trim();
    const governorate = normalizeGovernorate(raw);
    if (raw && !governorate) throw fail("Gouvernorat invalide.");
    values.push(governorate || null);
    sets.push(`governorate = $${values.length}`);
    changes.push({ label: "Gouvernorat", oldValue: before.governorate, newValue: governorate });
  }
  if (has("gender")) {
    const gender = String(body.gender || "").toUpperCase();
    if (gender && gender !== "MALE" && gender !== "FEMALE") throw fail("Genre invalide.");
    values.push(gender || null);
    sets.push(`gender = $${values.length}`);
    changes.push({ label: "Genre", oldValue: GENDER_LABEL[before.gender] || before.gender, newValue: GENDER_LABEL[gender] || gender });
  }
  if (has("annualBudget")) {
    const raw = String(body.annualBudget ?? "").trim();
    const amount = raw === "" ? null : Number(raw);
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) throw fail("Budget annuel invalide.");
    values.push(amount);
    sets.push(`annual_budget = $${values.length}`);
    changes.push({ label: "Budget annuel", oldValue: before.annual_budget === null || before.annual_budget === undefined ? "" : String(Number(before.annual_budget)), newValue: amount === null ? "" : String(amount) });
  }

  await users.updateIdentity(studentId, { prenom, nom, dateNaissance });
  if (newEmail) await users.updateEmail(studentId, newEmail);
  if (sets.length) {
    const { query } = require("../../db");
    await query(`UPDATE student_profiles SET ${sets.join(", ")} WHERE user_id = $1`, values);
  }
  await profileChanges.record(studentId, auth, actingRole(auth), changes);
  if (newEmail) {
    const emailService = require("./emailService");
    emailService.sendEmailChangedEmail(newEmail, prenom).catch((err) => require("../logger").warn({ err }, "Email de changement d'adresse non envoyé"));
    // L'ancienne adresse est prévenue aussi (si le changement n'était pas voulu).
    emailService.sendEmailChangedOldAddressEmail(user.email, prenom, newEmail).catch((err) => require("../logger").warn({ err }, "Email à l'ancienne adresse non envoyé"));
  }
  return getDetail(auth, studentId);
}

async function setStudyDestination(auth, studentId, body) {
  const row = await assertCanEdit(auth, studentId, "changer la destination");
  const countryRepo = require("../repositories/countryRepository");
  const programmeService = require("./programmeService");
  const country = await countryRepo.findById(String(body.countryId || ""));
  if (!country || country.active === false) {
    const error = new Error("Pays introuvable.");
    error.status = 400;
    throw error;
  }
  const levels = await programmeService.levelsForCountry(country.id);
  let level = null;
  if (levels.length) {
    level = levels.find((item) => item.id === String(body.levelId || ""));
    if (!level) {
      const error = new Error("Choisissez un niveau de ce pays.");
      error.status = 400;
      throw error;
    }
  }
  // Le pays principal change ; un 2e pays déjà ajouté (candidatures dans deux pays) est conservé.
  const others = (row.preferred_countries || []).slice(1).filter((name) => String(name).toLowerCase() !== country.name.toLowerCase());
  await students.setDestination(studentId, {
    preferredCountries: [country.name, ...others],
    targetLevel: level ? level.name : "",
    targetLevelId: level ? level.id : null
  });
  await require("./paymentService").retargetStudentPlan(studentId, country.id, level ? level.id : null);
  await profileChanges.record(studentId, auth, actingRole(auth), [
    { label: "Destination", oldValue: (row.preferred_countries || []).join(", "), newValue: country.name },
    { label: "Niveau visé", oldValue: row.target_level, newValue: level ? level.name : "" }
  ]);
  return getDetail(auth, studentId);
}

// Historique des modifications de la fiche (admin seulement).
async function profileHistory(auth, studentId) {
  if (!authRoles(auth).includes("ADMIN")) {
    const error = new Error("Historique réservé à l'administrateur.");
    error.status = 403;
    throw error;
  }
  return profileChanges.listForStudent(studentId);
}

// Clôture : l'étudiant sort complètement du processus (plus aucune liste ni pipeline),
// part à l'archive, et sa connexion est désactivée. Conseiller (du dossier) + Admin.
async function assertCanClose(auth, studentId) {
  const roles = authRoles(auth);
  if (!roles.some((role) => ["ADMIN", "SALES"].includes(role))) {
    const error = new Error("Seuls l'administrateur et le conseiller peuvent clôturer un étudiant.");
    error.status = 403;
    throw error;
  }
  const profile = await students.ensureProfile(studentId);
  if (!(await canViewStudent(auth, studentId, profile.assigned_sales_id))) {
    const error = new Error("Vous n’avez pas accès à ce dossier.");
    error.status = 403;
    throw error;
  }
  const user = await users.findById(studentId);
  if (!user || user.role !== "STUDENT") {
    const error = new Error("Étudiant introuvable.");
    error.status = 404;
    throw error;
  }
  return profile;
}

async function closeStudent(auth, studentId, reason) {
  await assertCanClose(auth, studentId);
  await students.closeStudent(studentId, auth.sub, String(reason || "").trim().slice(0, 500) || null);
  await users.setActive(studentId, false); // désactive la connexion de l'étudiant
  return { studentId, closed: true };
}

async function reopenStudent(auth, studentId) {
  await assertCanClose(auth, studentId);
  await students.reopenStudent(studentId);
  await users.setActive(studentId, true); // réactive la connexion
  return { studentId, closed: false };
}

async function listClosed(auth) {
  if (!authRoles(auth).some((role) => ["ADMIN", "SALES", "RDV"].includes(role))) {
    const error = new Error("Accès refusé.");
    error.status = 403;
    throw error;
  }
  const rows = await students.listClosed(auth);
  return rows.map((row) => ({
    id: row.id,
    prenom: row.prenom,
    nom: row.nom,
    email: row.email,
    avatarUrl: row.avatar_url || "",
    phone: row.phone || "",
    nationality: row.nationality || "",
    residenceCountry: row.residence_country || "",
    closedAt: row.closed_at ? new Date(row.closed_at).toISOString() : null,
    closedReason: row.closed_reason || "",
    salesName: row.sales_prenom ? `${row.sales_prenom} ${row.sales_nom || ""}`.trim() : null,
    closedByName: row.closed_by_prenom ? `${row.closed_by_prenom} ${row.closed_by_nom || ""}`.trim() : null
  }));
}

module.exports = { getMine, getDetail, saveOnboarding, updateIdentity, saveAvatar, listStudents, assignSales, assertCanView, setStudyDestination, staffUpdateProfile, profileHistory, closeStudent, reopenStudent, listClosed };
