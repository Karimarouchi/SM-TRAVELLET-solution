const users = require("../repositories/userRepository");
const managers = require("../repositories/managerRepository");
const { hashPassword } = require("../security/password");
const logger = require("../logger");

// Gestion des comptes Manager : réservée à l'admin (routes protégées par managerGuard + requireTrueAdmin).
function fail(message, status) {
  return Object.assign(new Error(message), { status });
}

function dto(row) {
  return {
    id: row.id,
    prenom: row.prenom,
    nom: row.nom,
    email: row.email,
    isActive: row.is_active !== false,
    pages: managers.PAGES.filter((page) => (row.pages || []).includes(page)),
    lastLoginAt: row.last_login_at || null,
    createdAt: row.created_at
  };
}

function cleanPages(pages) {
  return Array.isArray(pages) ? managers.PAGES.filter((page) => pages.includes(page)) : [];
}

async function list() {
  return { pages: managers.PAGES, managers: (await managers.listAll()).map(dto) };
}

async function managerOf(id) {
  const user = await users.findById(id);
  if (!user || user.role !== "MANAGER") throw fail("Manager introuvable.", 404);
  return user;
}

async function view(id) {
  const row = (await managers.listAll()).find((m) => m.id === id);
  return dto(row);
}

async function create(auth, body) {
  const prenom = String(body.prenom || "").trim();
  const nom = String(body.nom || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (prenom.length < 2) throw fail("Le prénom est obligatoire.", 400);
  if (nom.length < 2) throw fail("Le nom est obligatoire.", 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail("Adresse email invalide.", 400);
  if (password.length < 8) throw fail("Le mot de passe doit contenir au moins 8 caractères.", 400);
  if (await users.findByEmail(email)) throw fail("Un compte existe déjà avec cet email.", 409);

  const { salt, hash } = hashPassword(password);
  const user = await users.createUser({ prenom, nom, email, dateNaissance: "1990-01-01", salt, hash, role: "MANAGER" });
  await users.setMustChangePassword(user.id, true);
  await managers.setPages(user.id, cleanPages(body.pages));
  logger.info("Compte manager créé", { by: auth.sub, managerId: user.id });
  return view(user.id);
}

async function setPages(auth, id, pages) {
  const user = await managerOf(id);
  await managers.setPages(user.id, cleanPages(pages));
  managers.forget(user.id);
  logger.info("Pages d'un manager modifiées", { by: auth.sub, managerId: user.id });
  return view(user.id);
}

async function setActive(auth, id, isActive) {
  const user = await managerOf(id);
  await users.setActive(user.id, Boolean(isActive));
  managers.forget(user.id);
  logger.info("Compte manager bloqué/débloqué", { by: auth.sub, managerId: user.id, isActive: Boolean(isActive) });
  return view(user.id);
}

async function resetPassword(auth, id, password) {
  const user = await managerOf(id);
  const next = String(password || "");
  if (next.length < 8) throw fail("Le mot de passe doit contenir au moins 8 caractères.", 400);
  const { salt, hash } = hashPassword(next);
  await users.updatePassword(user.id, salt, hash);
  await users.setMustChangePassword(user.id, true);
  logger.info("Mot de passe manager réinitialisé", { by: auth.sub, managerId: user.id });
  return view(user.id);
}

async function remove(auth, id) {
  const user = await managerOf(id);
  try {
    await users.deleteById(user.id);
  } catch (error) {
    if (error.code === "23503") throw fail("Ce compte a déjà laissé des traces dans le CRM : bloquez-le plutôt que de le supprimer.", 409);
    throw error;
  }
  managers.forget(user.id);
  logger.info("Compte manager supprimé", { by: auth.sub, managerId: user.id });
  return { ok: true };
}

module.exports = { list, create, setPages, setActive, resetPassword, remove };
