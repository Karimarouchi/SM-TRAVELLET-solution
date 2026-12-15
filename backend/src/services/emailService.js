const nodemailer = require("nodemailer");
const path = require("path");
const env = require("../config/env");
const settingsRepository = require("../repositories/settingsRepository");
const { renderEmail, highlightBlock, rowsBlock, calloutBlock, esc, escLines, appUrl } = require("./emailTemplates");

// Expéditeur des emails (nom, adresse, mot de passe d'application SMTP) —
// réglable par l'admin depuis Paramètres, pas codé en dur : changer
// l'adresse d'envoi ne sert à rien sans le mot de passe d'application du
// nouveau compte, donc les deux vivent ensemble ici. On reconstruit le
// transporteur à chaque envoi (pas de cache) pour qu'un changement de
// réglage soit pris en compte immédiatement, sans redémarrer le serveur. À
// défaut de valeur en base, on retombe sur le .env (compte de secours de
// l'infrastructure).
function guessSmtpHost(address) {
  const domain = String(address || "").split("@")[1]?.toLowerCase();
  if (domain === "gmail.com" || domain === "googlemail.com") return "smtp.gmail.com";
  return "";
}

// Teste la connexion SMTP (serveur + identifiants) SANS envoyer d'email.
// Renvoie un message d'erreur lisible, ou null si tout est bon.
async function verifySmtp({ host, port, user, pass }) {
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 15000
  });
  try {
    await transporter.verify();
    return null;
  } catch (error) {
    const detail = String(error.response || error.message || "");
    if (error.code === "EAUTH" || /535|auth/i.test(detail)) {
      return `${host} refuse cette adresse ou ce mot de passe. Vérifiez qu'ils correspondent bien au serveur choisi (Gmail : mot de passe d'application ; Hostinger : mot de passe de la boîte mail).`;
    }
    if (/ENOTFOUND|EAI_AGAIN/.test(detail)) return `Serveur d'envoi introuvable : ${host}.`;
    if (/ETIMEDOUT|ECONNREFUSED|ECONNRESET|timeout/i.test(detail)) {
      return `Impossible de joindre ${host}:${port} (délai dépassé ou connexion refusée). Vérifiez le serveur et le port.`;
    }
    return `Connexion à ${host} impossible : ${detail.slice(0, 160)}`;
  } finally {
    transporter.close();
  }
}

// Adresse, mot de passe et serveur d'envoi courants (Paramètres, sinon .env) : la boîte mail de l'application les suit.
async function resolveMailboxConfig() {
  const secrets = await settingsRepository.getEmailSenderSecrets();
  const user = secrets.fromAddress || env.smtp.user;
  const pass = secrets.appPassword || env.smtp.pass;
  return {
    user,
    pass,
    fromName: secrets.fromName || env.smtp.fromName,
    smtpHost: secrets.smtpHost || guessSmtpHost(user) || env.smtp.host,
    smtpPort: secrets.smtpPort || env.smtp.port
  };
}

async function resolveSender() {
  const secrets = await settingsRepository.getEmailSenderSecrets();
  const user = secrets.fromAddress || env.smtp.user;
  const pass = secrets.appPassword || env.smtp.pass;
  const fromName = secrets.fromName || env.smtp.fromName;

  // Le serveur d'envoi doit correspondre à l'adresse : Gmail refuse un compte
  // Hostinger et inversement. Réglé dans Paramètres ; à défaut, déduit de
  // l'adresse (gmail.com → Gmail), sinon le .env.
  const host = secrets.smtpHost || guessSmtpHost(user) || env.smtp.host;
  const port = secrets.smtpPort || env.smtp.port;
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass }
  });
  transporter.use("compile", embedLogo);

  return {
    transporter,
    from: (nameSuffix = "") => `"${fromName}${nameSuffix}" <${user}>`
  };
}

// Les gabarits référencent le logo par « cid:smtravel-logo » : on joint le fichier au message.
const EMAIL_LOGO_PATH = path.join(__dirname, "..", "..", "assets", "logo-sm-travel-blanc.png");
function embedLogo(mail, done) {
  const html = mail.data.html;
  const attachments = mail.data.attachments || [];
  if (typeof html === "string" && html.includes("cid:smtravel-logo") && !attachments.some((a) => a.cid === "smtravel-logo")) {
    mail.data.attachments = [...attachments, { filename: "logo.png", path: EMAIL_LOGO_PATH, cid: "smtravel-logo", contentDisposition: "inline" }];
  }
  done();
}

// ── Gabarits des e-mails (mise en page commune : emailTemplates.js) ──

const SIGNATURE_NOTE = "Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet e-mail.";

function verificationEmailHtml(prenom, code) {
  return renderEmail({
    preheader: `Votre code de vérification SM Edu Travel : ${code}`,
    headerLabel: "Espace client",
    badge: { label: "Vérification", tone: "info" },
    title: `Bienvenue ${prenom} !`,
    introHtml: "Merci de vous être inscrit·e sur SM Edu Travel. Pour activer votre compte, saisissez le code ci-dessous dans l'application.",
    blocks: [highlightBlock({ label: "Votre code", value: code, spaced: true })],
    noteHtml: `Ce code est valable <strong>15 minutes</strong>. ${esc(SIGNATURE_NOTE)}`
  });
}

async function sendVerificationEmail(to, prenom, code) {
  const sender = await resolveSender();
  await sender.transporter.sendMail({
    from: sender.from(),
    to,
    subject: "Votre code de vérification SM Edu Travel",
    html: verificationEmailHtml(prenom, code),
    text: `Bonjour ${prenom}, votre code de vérification SM Edu Travel est : ${code} (valable 15 minutes).`
  });
}

function passwordResetEmailHtml(prenom, code) {
  return renderEmail({
    preheader: `Votre code de réinitialisation : ${code}`,
    headerLabel: "Sécurité du compte",
    badge: { label: "Mot de passe oublié", tone: "warning" },
    title: `Bonjour ${prenom}`,
    introHtml: "Vous avez demandé à réinitialiser votre mot de passe. Saisissez le code ci-dessous dans l'application pour en choisir un nouveau.",
    blocks: [
      highlightBlock({ label: "Code de réinitialisation", value: code, spaced: true, tone: "warning" }),
      calloutBlock({
        tone: "warning",
        title: "Ne partagez jamais ce code",
        html: "SM Edu Travel ne vous le demandera jamais, ni par téléphone ni par message."
      })
    ],
    noteHtml: `Ce code est valable <strong>15 minutes</strong>. Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail : votre mot de passe actuel reste valable.`
  });
}

async function sendPasswordResetEmail(to, prenom, code) {
  const sender = await resolveSender();
  await sender.transporter.sendMail({
    from: sender.from(),
    to,
    subject: "Votre code de réinitialisation SM Edu Travel",
    html: passwordResetEmailHtml(prenom, code),
    text: `Bonjour ${prenom}, votre code pour réinitialiser votre mot de passe SM Edu Travel est : ${code} (valable 15 minutes). Ne le communiquez à personne. Si vous n'êtes pas à l'origine de cette demande, ignorez cet email.`
  });
}

function interviewEmailHtml(prenom, { universityName, countryName, dateLabel, type, link, instructions }) {
  const online = type === "ONLINE";
  return renderEmail({
    preheader: `Entretien ${universityName} : ${dateLabel}`,
    headerLabel: "Candidature universitaire",
    badge: { label: "Entretien planifié", tone: "info" },
    title: `Bonjour ${prenom}, votre entretien est planifié`,
    introHtml: `Un entretien a été planifié dans le cadre de votre candidature pour <strong>${esc(universityName)}</strong>${countryName ? ` (${esc(countryName)})` : ""}. Notez bien la date ci-dessous.`,
    blocks: [
      rowsBlock([
        ["Université", universityName],
        ["Pays", countryName],
        ["Date et heure", dateLabel, { strong: true }],
        ["Format", online ? "En ligne" : "En présentiel"]
      ]),
      instructions ? calloutBlock({ tone: "info", title: "Consignes", html: escLines(instructions) }) : ""
    ],
    cta: online && link ? { label: "Rejoindre l'entretien", url: link } : undefined
  });
}

async function sendInterviewEmail(to, prenom, details) {
  const sender = await resolveSender();
  await sender.transporter.sendMail({
    from: sender.from(),
    to,
    subject: `Entretien planifié — ${details.universityName}`,
    html: interviewEmailHtml(prenom, details),
    text: `Bonjour ${prenom}, un entretien a été planifié pour votre candidature à ${details.universityName} (${details.countryName}) : ${details.dateLabel}.${details.link ? ` Lien : ${details.link}.` : ""}`
  });
}

function visaMeetingEmailHtml(prenom, { headerLabel, introText, dateLabel, type, link, location, instructions }) {
  const online = type === "ONLINE";
  return renderEmail({
    preheader: `${headerLabel} : ${dateLabel}`,
    headerLabel: "Dossier visa",
    badge: { label: headerLabel, tone: "info" },
    title: `Bonjour ${prenom}`,
    introHtml: esc(introText),
    blocks: [
      rowsBlock([
        ["Date et heure", dateLabel, { strong: true }],
        type ? ["Format", online ? "Réunion en ligne" : "Réunion en présentiel"] : null,
        location && !link ? ["Lieu", location] : null
      ].filter(Boolean)),
      instructions ? calloutBlock({ tone: "info", title: "Consignes", html: escLines(instructions) }) : ""
    ],
    cta: link ? { label: "Rejoindre la réunion", url: link } : undefined,
    noteHtml: "Retrouvez le détail de votre dossier visa directement depuis votre espace SM Edu Travel."
  });
}

async function sendVisaPrepMeetingEmail(to, prenom, { dateLabel, type, location, instructions }) {
  const isOnline = type === "ONLINE";
  const sender = await resolveSender();
  const subject = "Réunion de préparation à votre entretien visa";
  const text = `Bonjour ${prenom}, une réunion de préparation à votre entretien visa a été planifiée : ${dateLabel} (${isOnline ? "en ligne" : "en présentiel"}). ${location ? `${isOnline ? "Lien" : "Adresse"} : ${location}.` : ""}`;
  const info = await sender.transporter.sendMail({
    from: sender.from(),
    to,
    subject,
    html: visaMeetingEmailHtml(prenom, {
      headerLabel: "Préparation à l'entretien visa",
      introText: "Votre gestionnaire de dossiers a planifié une réunion pour vous préparer à votre entretien visa. Merci de bien noter la date ci-dessous.",
      dateLabel,
      type,
      link: isOnline ? location : null,
      location: !isOnline ? location : null,
      instructions
    }),
    text
  });
  return { subject, text, messageId: info?.messageId || null };
}

async function sendVisaEmbassyAppointmentEmail(to, prenom, { dateLabel }) {
  const sender = await resolveSender();
  const subject = "Votre rendez-vous à l'ambassade pour l'entretien visa";
  const text = `Bonjour ${prenom}, votre rendez-vous à l'ambassade pour l'entretien visa est fixé le : ${dateLabel}.`;
  const info = await sender.transporter.sendMail({
    from: sender.from(),
    to,
    subject,
    html: visaMeetingEmailHtml(prenom, {
      headerLabel: "Rendez-vous ambassade",
      introText: "Le rendez-vous pour votre entretien visa auprès de l'ambassade/du consulat a été enregistré. Merci de bien noter la date ci-dessous.",
      dateLabel
    }),
    text
  });
  return { subject, text, messageId: info?.messageId || null };
}

// Alerte destinée à l'équipe (dossier bloqué, sauvegarde en échec…).
// options : title, tone ("warning" | "danger"), rows [[libellé, valeur]],
// actionText, link (adresse dans l'application), linkLabel.
function alertEmailHtml(subject, message, options = {}) {
  const tone = options.tone || "danger";
  const rows = options.rows || [];
  return renderEmail({
    preheader: options.title || subject,
    headerLabel: "Alerte plateforme",
    audience: "staff",
    badge: { label: tone === "danger" ? "Alerte" : "À traiter", tone },
    title: options.title || subject,
    introHtml: options.intro ? esc(options.intro) : "",
    blocks: [
      rows.length ? rowsBlock(rows) : "",
      message || options.actionText
        ? calloutBlock({
            tone,
            title: options.actionText ? "Action requise" : undefined,
            html: options.actionText ? esc(options.actionText) : `<span style="font-family:Consolas,'Courier New',monospace;font-size:13px;">${escLines(message)}</span>`
          })
        : ""
    ],
    cta: options.link ? { label: options.linkLabel || "Ouvrir dans SM Edu Travel", url: appUrl(options.link), tone } : undefined
  });
}

// Alerte technique générique (ex. sauvegarde en échec/en retard) et alertes
// métier structurées (dossier bloqué) : même gabarit.
async function sendAlertEmail(to, subject, message, options = {}) {
  const sender = await resolveSender();
  await sender.transporter.sendMail({
    from: sender.from(" — Alertes"),
    to,
    subject: `[ALERTE] ${subject}`,
    text: message,
    html: alertEmailHtml(subject, message, options)
  });
}

// Décision d'une université (acceptation ou refus) pour une filière précise.
function applicationDecisionEmailHtml(prenom, { accepted, universityName, fieldOfStudy, countryName, reason }) {
  return renderEmail({
    preheader: accepted ? `Candidature acceptée : ${universityName}` : `Réponse à votre candidature : ${universityName}`,
    headerLabel: "Candidature universitaire",
    badge: { label: accepted ? "Candidature acceptée" : "Candidature refusée", tone: accepted ? "success" : "danger" },
    title: accepted ? `Félicitations ${prenom} !` : `Bonjour ${prenom}`,
    introHtml: accepted
      ? `Bonne nouvelle : votre candidature à <strong>${esc(universityName)}</strong> a été <strong>acceptée</strong>. Votre conseiller va maintenant vous accompagner pour préparer votre dossier visa.`
      : `Nous avons le regret de vous informer que votre candidature à <strong>${esc(universityName)}</strong> a été <strong>refusée</strong> par l'université. Votre conseiller reste à votre disposition pour étudier avec vous une autre option.`,
    blocks: [
      rowsBlock([
        ["Université", universityName],
        ["Filière", fieldOfStudy],
        ["Pays", countryName],
        ["Décision", accepted ? "Acceptée" : "Refusée", { strong: true }]
      ], { accent: accepted ? "#059669" : "#dc2626" }),
      !accepted && reason ? calloutBlock({ tone: "danger", title: "Motif communiqué", html: escLines(reason) }) : ""
    ],
    cta: { label: accepted ? "Préparer mon visa" : "Voir mes candidatures", url: appUrl("/espace"), tone: accepted ? "success" : "info" }
  });
}

async function sendApplicationDecisionEmail(to, prenom, details) {
  const { accepted, universityName, fieldOfStudy, countryName, reason } = details;
  const target = fieldOfStudy ? `${universityName} (${fieldOfStudy})` : universityName;
  const sender = await resolveSender();
  const subject = accepted ? `Félicitations — candidature acceptée : ${target}` : `Candidature refusée : ${target}`;
  const text = `Bonjour ${prenom}, votre candidature à ${target}${countryName ? ` (${countryName})` : ""} a été ${accepted ? "acceptée" : "refusée"}.${!accepted && reason ? ` Motif : ${reason}.` : ""}`;
  const info = await sender.transporter.sendMail({
    from: sender.from(),
    to,
    subject,
    html: applicationDecisionEmailHtml(prenom, details),
    text
  });
  return { subject, text, messageId: info?.messageId || null };
}

// Étapes du dossier envoyées par le système : candidature déposée, visa accepté, visa refusé.
const STEP_EMAILS = {
  APPLIED: {
    badge: { label: "Candidature déposée", tone: "info" },
    subject: (target) => `Candidature déposée : ${target}`,
    title: (prenom) => `Bonjour ${prenom}`,
    intro: (university) => `Votre candidature à <strong>${esc(university)}</strong> vient d'être <strong>déposée</strong> par votre Gestionnaire de dossiers. Nous attendons maintenant la réponse de l'université : vous serez prévenu(e) dès qu'elle arrive.`,
    text: (prenom, target) => `Bonjour ${prenom}, votre candidature à ${target} a été déposée. Nous attendons la réponse de l'université et vous préviendrons dès qu'elle arrive.`,
    decision: "Déposée",
    accent: "#4f46e5",
    cta: { label: "Suivre ma candidature", tone: "info" }
  },
  VISA_SUBMITTED: {
    badge: { label: "Prise de rendez-vous visa", tone: "info" },
    subject: (target) => `Prise de rendez-vous visa : ${target}`,
    title: (prenom) => `Bonjour ${prenom}`,
    intro: (university) => `Votre dossier visa pour vos études à <strong>${esc(university)}</strong> a été <strong>déposé</strong> par votre Gestionnaire de dossiers. Nous attendons maintenant la décision : vous serez prévenu(e) dès qu'elle arrive.`,
    text: (prenom, target) => `Bonjour ${prenom}, votre dossier visa pour ${target} a été déposé. Nous attendons la décision et vous préviendrons dès qu'elle arrive.`,
    decision: "Prise de rendez-vous visa",
    accent: "#4f46e5",
    cta: { label: "Suivre mon dossier", tone: "info" }
  },
  VISA_ACCEPTED: {
    badge: { label: "Visa accepté", tone: "success" },
    subject: (target) => `Félicitations — visa accepté : ${target}`,
    title: (prenom) => `Félicitations ${prenom} !`,
    intro: (university) => `Excellente nouvelle : votre <strong>visa a été accepté</strong> pour vos études à <strong>${esc(university)}</strong>. Votre dossier est désormais complet. Votre conseiller reste disponible pour la suite (logement, voyage, accueil).`,
    text: (prenom, target) => `Félicitations ${prenom}, votre visa a été accepté pour ${target}. Votre dossier est désormais complet.`,
    decision: "Visa accepté",
    accent: "#059669",
    cta: { label: "Voir mon dossier", tone: "success" }
  },
  VISA_REJECTED: {
    badge: { label: "Visa refusé", tone: "danger" },
    subject: (target) => `Réponse à votre demande de visa : ${target}`,
    title: (prenom) => `Bonjour ${prenom}`,
    intro: (university) => `Nous avons le regret de vous informer que votre <strong>demande de visa a été refusée</strong> pour vos études à <strong>${esc(university)}</strong>. Votre conseiller va vous contacter pour étudier avec vous la suite : une nouvelle demande reste possible.`,
    text: (prenom, target) => `Bonjour ${prenom}, votre demande de visa pour ${target} a été refusée. Votre conseiller va vous contacter pour étudier la suite.`,
    decision: "Visa refusé",
    accent: "#dc2626",
    cta: { label: "Voir mon dossier", tone: "info" }
  }
};

function applicationStepEmailHtml(prenom, { step, universityName, fieldOfStudy, countryName, reason }) {
  const config = STEP_EMAILS[step];
  return renderEmail({
    preheader: config.subject(universityName),
    headerLabel: step === "APPLIED" ? "Candidature universitaire" : "Demande de visa",
    badge: config.badge,
    title: config.title(prenom),
    introHtml: config.intro(universityName),
    blocks: [
      rowsBlock([
        ["Université", universityName],
        ["Filière", fieldOfStudy],
        ["Pays", countryName],
        ["Étape", config.decision, { strong: true }]
      ], { accent: config.accent }),
      step === "VISA_REJECTED" && reason ? calloutBlock({ tone: "danger", title: "Motif communiqué", html: escLines(reason) }) : ""
    ],
    cta: { label: config.cta.label, url: appUrl("/espace"), tone: config.cta.tone }
  });
}

// Renvoie l'objet et le texte envoyés (une copie est gardée dans l'espace de l'étudiant).
async function sendApplicationStepEmail(to, prenom, details) {
  const config = STEP_EMAILS[details.step];
  if (!config) throw new Error(`Étape d'e-mail inconnue : ${details.step}`);
  const target = details.fieldOfStudy ? `${details.universityName} (${details.fieldOfStudy})` : details.universityName;
  const subject = config.subject(target);
  const text = `${config.text(prenom, target)}${details.step === "VISA_REJECTED" && details.reason ? ` Motif : ${details.reason}.` : ""}`;
  const sender = await resolveSender();
  const info = await sender.transporter.sendMail({ from: sender.from(), to, subject, html: applicationStepEmailHtml(prenom, details), text });
  return { subject, text, messageId: info?.messageId || null };
}

// Reçu de paiement : envoyé à l'étudiant à chaque paiement enregistré.
function paymentReceiptEmailHtml(prenom, d) {
  const settled = /soldé/i.test(d.remainingLabel || "");
  return renderEmail({
    preheader: `Reçu n° ${d.receiptNumber} : ${d.amountLabel}`,
    headerLabel: "Reçu de paiement",
    badge: { label: "Paiement reçu", tone: "success" },
    title: `Merci ${prenom}`,
    introHtml: "Nous avons bien enregistré votre paiement. Conservez ce reçu : son numéro permet de le retrouver à tout moment.",
    blocks: [
      highlightBlock({ label: "Reçu n°", value: d.receiptNumber, tone: "success" }),
      rowsBlock([
        ["Montant payé", d.amountLabel, { strong: true }],
        ["Pour", d.trancheLabel],
        ["Destination", d.countryName],
        ["Date", d.dateLabel],
        ["Mode de paiement", d.methodLabel],
        d.reference ? [d.referenceLabel || "Référence", d.reference] : null
      ].filter(Boolean)),
      rowsBlock([
        ["Prix total", d.totalLabel],
        ["Déjà payé", d.paidLabel],
        ["Reste à payer", d.remainingLabel, { strong: !settled }]
      ]),
      settled ? calloutBlock({ tone: "success", title: "Paiement soldé", html: "Merci, vous n'avez plus rien à régler pour ce dossier." }) : ""
    ]
  });
}

async function sendPaymentReceiptEmail(to, prenom, details) {
  const sender = await resolveSender();
  await sender.transporter.sendMail({
    from: sender.from(),
    to,
    subject: `Reçu de paiement n° ${details.receiptNumber} — SM Edu Travel`,
    html: paymentReceiptEmailHtml(prenom, details),
    text: `Bonjour ${prenom}, nous avons bien enregistré votre paiement de ${details.amountLabel} (${details.trancheLabel}, ${details.countryName}) le ${details.dateLabel}. Reçu n° ${details.receiptNumber}. Mode : ${details.methodLabel}${details.reference ? ` (${details.referenceLabel || "réf."} ${details.reference})` : ""}. Reste à payer : ${details.remainingLabel}.`
  });
}

// Paiement de la tranche visa : demande à l'acceptation, rappel avant/le jour de la date limite.
function visaPaymentEmailHtml(prenom, { kind, countryName, remainingLabel, deadlineLabel }) {
  const reminder = kind === "reminder_d2" || kind === "reminder_d0";
  const intro = kind === "request"
    ? `Votre candidature a été acceptée. Pour ouvrir votre dossier visa (documents et rendez-vous de préparation), merci de régler la <strong>tranche visa</strong> (totalité ou une partie, à convenir avec votre conseiller).`
    : kind === "reminder_d2"
      ? `Rappel : la date limite promise pour le reste de votre paiement visa est dans <strong>2 jours</strong>.`
      : `Rappel : la date limite promise pour le reste de votre paiement visa est <strong>aujourd'hui</strong>.`;
  return renderEmail({
    preheader: reminder ? "Rappel de paiement visa" : "Paiement de la tranche visa",
    headerLabel: "Paiement visa",
    badge: { label: reminder ? "Rappel" : "Paiement à régler", tone: "warning" },
    title: `Bonjour ${prenom}`,
    introHtml: intro,
    blocks: [
      rowsBlock([
        ["Pays", countryName],
        ["Reste à payer", remainingLabel, { strong: true }],
        ["Date limite", deadlineLabel || ""]
      ], { accent: "#d97706" })
    ]
  });
}

async function sendVisaPaymentEmail(to, prenom, details) {
  const sender = await resolveSender();
  const subject = details.kind === "request" ? "Paiement de la tranche visa — SM Edu Travel" : "Rappel : paiement visa — SM Edu Travel";
  await sender.transporter.sendMail({
    from: sender.from(),
    to,
    subject,
    html: visaPaymentEmailHtml(prenom, details),
    text: `Bonjour ${prenom}, reste à payer pour votre dossier visa (${details.countryName}) : ${details.remainingLabel}.${details.deadlineLabel ? ` Date limite : ${details.deadlineLabel}.` : ""}`
  });
}

// Aperçus (pages HTML de test) : utilisé par les scripts de vérification visuelle.
const templates = {
  verification: verificationEmailHtml,
  passwordReset: passwordResetEmailHtml,
  interview: interviewEmailHtml,
  visaMeeting: visaMeetingEmailHtml,
  alert: alertEmailHtml,
  applicationDecision: applicationDecisionEmailHtml,
  applicationStep: applicationStepEmailHtml,
  paymentReceipt: paymentReceiptEmailHtml
};

// Prévient l'étudiant que l'adresse de connexion de son compte a été modifiée par l'équipe.
async function sendEmailChangedEmail(to, prenom) {
  const sender = await resolveSender();
  const subject = "Votre adresse e-mail a été mise à jour";
  const text = `Bonjour ${prenom}, l'adresse e-mail de votre compte SM Edu Travel est désormais ${to}. Utilisez-la pour vous connecter ; votre mot de passe reste inchangé.`;
  const info = await sender.transporter.sendMail({
    from: sender.from(),
    to,
    subject,
    html: renderEmail({
      preheader: "Votre adresse e-mail a été mise à jour",
      headerLabel: "Compte",
      title: `Bonjour ${prenom}`,
      introHtml: `L'adresse e-mail de votre compte a été mise à jour par l'équipe SM Edu Travel. Vous pouvez désormais vous connecter avec <strong>${esc(to)}</strong> ; votre mot de passe reste inchangé.`,
      blocks: [],
      cta: { label: "Me connecter", url: appUrl("/login"), tone: "info" },
      noteHtml: "Si vous n'êtes pas à l'origine de cette demande, contactez l'équipe SM Edu Travel."
    }),
    text
  });
  return { subject, text, messageId: info?.messageId || null };
}

// Prévient l'ANCIENNE adresse qu'elle n'est plus celle du compte (protection si ce n'était pas voulu).
// La nouvelle adresse est masquée en partie.
function maskEmail(email) {
  const [local, domain] = String(email || "").split("@");
  if (!domain) return "";
  const shown = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${shown}${"•".repeat(Math.max(3, local.length - shown.length))}@${domain}`;
}

async function sendEmailChangedOldAddressEmail(oldEmail, prenom, newEmail) {
  const sender = await resolveSender();
  const subject = "L'adresse e-mail de votre compte a été changée";
  const masked = maskEmail(newEmail);
  const text = `Bonjour ${prenom}, l'adresse e-mail de votre compte SM Edu Travel a été remplacée par ${masked} par l'équipe SM Edu Travel. Cette adresse ne permet plus de vous connecter. Si vous n'êtes pas à l'origine de ce changement, contactez l'équipe SM Edu Travel.`;
  await sender.transporter.sendMail({
    from: sender.from(),
    to: oldEmail,
    subject,
    html: renderEmail({
      preheader: subject,
      headerLabel: "Compte",
      title: `Bonjour ${prenom}`,
      introHtml: `L'adresse e-mail de votre compte SM Edu Travel a été remplacée par <strong>${esc(masked)}</strong> par l'équipe SM Edu Travel. Cette adresse-ci ne permet plus de vous connecter ; votre mot de passe reste inchangé.`,
      blocks: [],
      cta: null,
      noteHtml: "Si vous n'êtes pas à l'origine de ce changement, contactez rapidement l'équipe SM Edu Travel."
    }),
    text
  });
  return { subject, text };
}

// Mise en attente du dossier : début, nouvelle date de reprise, ou reprise. Le motif interne n'est jamais montré.
async function sendHoldEmail(to, prenom, { kind, untilLabel }) {
  const sender = await resolveSender();
  const resumed = kind === "RESUMED";
  const subject = resumed ? "Votre dossier reprend — SM Edu Travel" : kind === "CHANGED" ? "Nouvelle date de reprise de votre dossier — SM Edu Travel" : "Votre dossier est en attente — SM Edu Travel";
  const text = resumed
    ? `Bonjour ${prenom}, votre dossier n'est plus en attente : votre équipe SM Edu Travel reprend son suivi.`
    : `Bonjour ${prenom}, votre dossier est en attente. Il reprendra le ${untilLabel} : votre équipe SM Edu Travel vous recontactera.`;
  await sender.transporter.sendMail({
    from: sender.from(),
    to,
    subject,
    html: renderEmail({
      preheader: resumed ? "Votre dossier reprend" : `Reprise le ${untilLabel}`,
      headerLabel: "Votre dossier",
      badge: { label: resumed ? "Dossier repris" : "En attente", tone: resumed ? "success" : "info" },
      title: `Bonjour ${prenom}`,
      introHtml: resumed
        ? "Votre dossier n'est plus en attente : votre équipe reprend son suivi et reviendra vers vous rapidement."
        : kind === "CHANGED"
          ? "La date de reprise de votre dossier a été modifiée par votre équipe."
          : "Votre dossier est mis en pause pour le moment. Rien n'est perdu : il reprendra à la date ci-dessous et votre équipe vous recontactera.",
      blocks: resumed ? [] : [highlightBlock({ label: "Reprise du dossier", value: untilLabel, tone: "info" })],
      cta: { label: "Voir mon espace", url: appUrl("/espace"), tone: "info" }
    }),
    text
  });
}

module.exports = {
  sendHoldEmail,
  sendEmailChangedEmail,
  sendEmailChangedOldAddressEmail,
  resolveSender,
  resolveMailboxConfig,
  templates,
  sendPaymentReceiptEmail,
  sendVisaPaymentEmail,
  sendApplicationDecisionEmail,
  sendApplicationStepEmail,
  verifySmtp,
  guessSmtpHost,
  sendPasswordResetEmail,
  sendVerificationEmail,
  sendInterviewEmail,
  sendAlertEmail,
  sendVisaPrepMeetingEmail,
  sendVisaEmbassyAppointmentEmail
};
