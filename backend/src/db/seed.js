const crypto = require("crypto");
const users = require("../repositories/userRepository");
const students = require("../repositories/studentRepository");
const sales = require("../repositories/salesRepository");
const { hashPassword } = require("../security/password");

// Comptes de démo (dev uniquement). Aucun mot de passe n'est écrit dans le
// code : il vient de backend/.env (SEED_*_PASSWORD, fichier non versionné).
// S'il manque, un mot de passe aléatoire est généré et affiché une seule fois
// dans la console, au moment où le compte est créé.
const ACCOUNTS = [
  {
    prenom: "Amira",
    nom: "Ben Ali",
    email: "demo@smtravel.fr",
    dateNaissance: "2000-05-15",
    passwordEnv: "SEED_STUDENT_PASSWORD",
    role: "STUDENT"
  },
  {
    prenom: "Karim",
    nom: "Mansour",
    email: "sales@smtravel.fr",
    dateNaissance: "1994-03-10",
    passwordEnv: "SEED_SALES_PASSWORD",
    role: "SALES"
  },
  {
    prenom: "Sara",
    nom: "Haddad",
    email: "admin@smtravel.fr",
    dateNaissance: "1988-11-02",
    passwordEnv: "SEED_ADMIN_PASSWORD",
    role: "ADMIN"
  }
];

function seedPassword(envName) {
  const fromEnv = String(process.env[envName] || "").trim();
  if (fromEnv) return { value: fromEnv, generated: false };
  return { value: crypto.randomBytes(12).toString("base64url"), generated: true };
}

async function seed() {
  // Double garde-fou : server.js ne l'appelle déjà pas en production.
  if (process.env.NODE_ENV === "production") return;

  for (const { passwordEnv, ...account } of ACCOUNTS) {
    let user = await users.findByEmail(account.email);
    if (!user) {
      const secret = seedPassword(passwordEnv);
      const { salt, hash } = hashPassword(secret.value);
      user = await users.createUser({ ...account, salt, hash });
      console.log(secret.generated
        ? `Compte de démo créé : ${account.email} (${account.role}) — mot de passe généré : ${secret.value} (définissez ${passwordEnv} dans backend/.env pour le fixer)`
        : `Compte de démo créé : ${account.email} (${account.role}) — mot de passe : ${passwordEnv} dans backend/.env`);
    }
    if (user.role !== account.role) {
      const { query } = require("../../db");
      await query("UPDATE users SET role = $2 WHERE id = $1", [user.id, account.role]);
      user.role = account.role;
    }
    if (user.role === "STUDENT") await students.ensureProfile(user.id);
    if (user.role === "SALES") await sales.ensureProfile(user.id);
  }

  const student = await users.findByEmail("demo@smtravel.fr");
  const counselor = await users.findByEmail("sales@smtravel.fr");
  if (student && counselor) {
    const profile = await students.findByUserId(student.id);
    if (profile && !profile.assigned_sales_id) {
      await students.assignSales(student.id, counselor.id);
    }
  }
}

module.exports = { seed };
