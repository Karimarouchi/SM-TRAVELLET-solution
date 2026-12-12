const { verifyToken } = require("./jwt");
const managers = require("../repositories/managerRepository");

// Un compte Manager porte dans son jeton le rôle ADMIN (donc tout le code « admin » existant fonctionne),
// plus le marqueur manager:true. Ce garde-fou, placé avant toutes les routes /api, le ramène aux seules
// pages que l'admin lui a cochées. Les droits sont relus en base à chaque requête (cache 3 s) : une page
// retirée ou un compte bloqué prend effet tout de suite, sans attendre l'expiration du jeton.
const ANY = "any";
const ADMIN_ONLY = null;
const RH_ANY = ["rh", "rh_employees", "rh_leave", "rh_attendance", "rh_payroll", "rh_absences", "rh_settings"];

// Première règle qui correspond gagne. pages = pages qui ouvrent la route ; ADMIN_ONLY = jamais pour un manager.
const RULES = [
  { test: /^\/admin\/managers(\/|$)/, pages: ADMIN_ONLY },
  { test: /^\/admin\/users\/[^/]+\/(roles|permissions)$/, pages: ADMIN_ONLY },
  // Espace RH découpé : chaque sous-page a sa propre case. Les listes d'employés/congés servent à plusieurs écrans (lecture ouverte à tout l'RH).
  { test: /^\/admin\/hr\/(payroll|branding)(\/|$)/, pages: ["rh_payroll"] },
  { test: /^\/admin\/hr\/leave(\/|$)/, pages: ["rh_leave"], readPages: ["rh_leave", "rh_employees", "rh_attendance", "rh_absences", "rh_payroll"] },
  { test: /^\/admin\/hr\/attendance(\/|$)/, pages: ["rh_attendance"], readPages: ["rh_attendance", "rh_payroll"] },
  { test: /^\/admin\/hr\/absences(\/|$)/, pages: ["rh_absences"], readPages: ["rh_absences", "rh_payroll"] },
  { test: /^\/admin\/hr\/(settings|holidays)(\/|$)/, pages: ["rh_settings"], readPages: RH_ANY },
  { test: /^\/admin\/hr\/(employees|documents|document-requests|attestations)(\/|$)/, pages: ["rh_employees"], readPages: RH_ANY },
  { test: /^\/admin\/hr(\/|$)/, pages: ["rh"], readPages: RH_ANY },
  { test: /^\/admin\/finance(\/|$)/, pages: ["finance"] },
  { test: /^\/admin\/commission-payouts\/users\//, pages: ["finance", "users"] },
  { test: /^\/admin\/commission-(payouts|rules|earnings|claims)(\/|$)/, pages: ["finance", "dashboard"] },
  { test: /^\/admin\/(programmes|avis)(\/|$)/, pages: ["vitrine"] },
  { test: /^\/admin\/(countries|universities|documents)(\/|$)/, pages: ["vitrine"], readPages: ANY },
  { test: /^\/admin\/(insights|dashboard)(\/|$)/, pages: ["dashboard"] },
  { test: /^\/admin\/(board|performance|students-overview|auto-assign-shares)(\/|$)/, pages: ["dashboard", "users"] },
  { test: /^\/admin\/users(\/|$)/, pages: ["users"] },
  { test: /^\/admin\/(sales|rdv|rdv-assignments|rdv-unassigned-applications|students)(\/|$)/, pages: ["users"], readPages: ["dashboard", "users"] },
  { test: /^\/admin\/(settings|backup|google)(\/|$)/, pages: ["settings"] },
  { test: /^\/archive(\/|$)/, pages: ["archive"] },
  { test: /^\/whatsapp\/diagnostic(\/|$)/, pages: ["whatsapp", "settings"] },
  { test: /^\/whatsapp\/(?!webhook)/, pages: ["whatsapp"] }
];

function pageRuleFor(path, method) {
  for (const rule of RULES) {
    if (!rule.test.test(path)) continue;
    const read = method === "GET" || method === "HEAD";
    return read && rule.readPages !== undefined ? rule.readPages : rule.pages;
  }
  // Toute autre route /admin non prévue est refusée : le garde-fou échoue toujours « fermé ».
  if (/^\/admin(\/|$)/.test(path)) return ADMIN_ONLY;
  return ANY;
}

function bearer(req) {
  const header = req.headers.authorization || "";
  return header.startsWith("Bearer ") ? header.slice(7) : "";
}

async function managerGuard(req, res, next) {
  const token = bearer(req);
  if (!token) return next();
  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    return next(); // jeton invalide : requireAuth répondra 401 lui-même
  }
  // Routes d'authentification : jamais bloquées ici (connexion, déconnexion, mot de passe oublié).
  if (/^\/auth\//.test(req.path)) return next();

  try {
    const access = await managers.accessOf(payload.sub);
    if (!access || !access.active) {
      return res.status(401).json({ error: "Ce compte est bloqué. Contactez l'administrateur.", code: "ACCOUNT_BLOCKED" });
    }
    // Jeton manager mais compte plus manager (ou l'inverse) : session invalide.
    if (Boolean(payload.manager) !== access.isManager) {
      return res.status(401).json({ error: "Session expirée. Reconnectez-vous." });
    }
    if (!payload.manager) return next();
    const path = req.path;
    const needed = pageRuleFor(path, req.method);
    if (needed === ANY) return next();
    if (needed === ADMIN_ONLY) return res.status(403).json({ error: "Réservé à l'administrateur.", code: "ADMIN_ONLY" });
    if (needed === "any" || needed.some((page) => access.pages.includes(page))) return next();
    return res.status(403).json({ error: "Cette page ne fait pas partie de vos accès.", code: "PAGE_FORBIDDEN" });
  } catch (error) {
    return next(error);
  }
}

// Ceinture et bretelles sur les routes de gestion des managers : un manager porte le rôle ADMIN dans son jeton.
function requireTrueAdmin(req, res, next) {
  if (req.auth?.manager) return res.status(403).json({ error: "Réservé à l'administrateur.", code: "ADMIN_ONLY" });
  return next();
}

module.exports = { managerGuard, requireTrueAdmin, pageRuleFor };
