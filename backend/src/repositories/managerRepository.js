const { query } = require("../../db");

// Pages de l'admin qu'un manager peut recevoir (cases à cocher dans « Utilisateurs > Managers »).
const PAGES = ["dashboard", "finance", "users", "vitrine", "archive", "whatsapp", "rh", "rh_employees", "rh_leave", "rh_attendance", "rh_payroll", "rh_absences", "rh_settings", "settings"];

async function pagesOf(userId) {
  const result = await query("SELECT page FROM manager_pages WHERE user_id = $1", [userId]);
  return PAGES.filter((page) => result.rows.some((row) => row.page === page));
}

async function setPages(userId, pages) {
  await query("DELETE FROM manager_pages WHERE user_id = $1", [userId]);
  for (const page of pages) {
    if (!PAGES.includes(page)) continue;
    await query("INSERT INTO manager_pages (user_id, page) VALUES ($1, $2) ON CONFLICT DO NOTHING", [userId, page]);
  }
}

async function listAll() {
  const result = await query(
    `SELECT u.id, u.prenom, u.nom, u.email, u.is_active, u.created_at, u.last_login_at,
            COALESCE((SELECT array_agg(mp.page) FROM manager_pages mp WHERE mp.user_id = u.id), '{}') AS pages
     FROM users u WHERE u.role = 'MANAGER' ORDER BY u.created_at ASC`
  );
  return result.rows;
}

// État du compte relu en base à chaque requête (cache de 3 s) : un compte bloqué ou supprimé perd l'accès tout de suite,
// sans attendre l'expiration de son jeton. Pour un manager, on lit aussi ses pages.
const cache = new Map();
const TTL_MS = 3000;

async function accessOf(userId) {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const result = await query("SELECT role, is_active FROM users WHERE id = $1", [userId]);
  const row = result.rows[0];
  const value = row ? { active: row.is_active !== false, isManager: row.role === "MANAGER", pages: row.role === "MANAGER" ? await pagesOf(userId) : [] } : null;
  cache.set(userId, { at: Date.now(), value });
  return value;
}

function forget(userId) {
  cache.delete(userId);
}

module.exports = { PAGES, pagesOf, setPages, listAll, accessOf, forget };
