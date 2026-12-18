const { query } = require("../../db");

// Lit la ligne unique de configuration du thème (toujours présente après la migration 105).
async function get() {
  const { rows } = await query(
    `SELECT theme_key, enabled, starts_on, ends_on, message, updated_at FROM site_theme WHERE id = TRUE`
  );
  return rows[0] || null;
}

// Écrit la configuration (ligne unique). starts_on / ends_on / message peuvent être NULL.
async function set({ themeKey, enabled, startsOn, endsOn, message }) {
  const { rows } = await query(
    `UPDATE site_theme
        SET theme_key = $1, enabled = $2, starts_on = $3, ends_on = $4, message = $5, updated_at = NOW()
      WHERE id = TRUE
      RETURNING theme_key, enabled, starts_on, ends_on, message, updated_at`,
    [themeKey, enabled, startsOn || null, endsOn || null, message || null]
  );
  return rows[0];
}

module.exports = { get, set };
