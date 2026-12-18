const { query } = require("../../db");

// Réglages par thème : activé, message, et date de référence optionnelle (ancre).
// Les dates d'affichage sont calculées dans le service à partir de cette ancre.
async function all() {
  const { rows } = await query(
    `SELECT theme_key, enabled, message, anchor_start, anchor_end FROM site_theme_prefs`
  );
  const map = {};
  for (const r of rows) {
    map[r.theme_key] = { enabled: r.enabled, message: r.message, anchorStart: r.anchor_start, anchorEnd: r.anchor_end };
  }
  return map;
}

async function set(themeKey, enabled, message, anchorStart, anchorEnd) {
  await query(
    `INSERT INTO site_theme_prefs (theme_key, enabled, message, anchor_start, anchor_end, updated_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     ON CONFLICT (theme_key) DO UPDATE
       SET enabled = $2, message = $3, anchor_start = $4, anchor_end = $5, updated_at = NOW()`,
    [themeKey, enabled, message || null, anchorStart || null, anchorEnd || null]
  );
}

module.exports = { all, set };
