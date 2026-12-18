const { query } = require("../../db");

// Réglages par thème (activé + message). Les dates sont calculées dans le service.
async function all() {
  const { rows } = await query(`SELECT theme_key, enabled, message FROM site_theme_prefs`);
  const map = {};
  for (const r of rows) map[r.theme_key] = { enabled: r.enabled, message: r.message };
  return map;
}

async function set(themeKey, enabled, message) {
  await query(
    `INSERT INTO site_theme_prefs (theme_key, enabled, message, updated_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (theme_key) DO UPDATE SET enabled = $2, message = $3, updated_at = NOW()`,
    [themeKey, enabled, message || null]
  );
}

module.exports = { all, set };
