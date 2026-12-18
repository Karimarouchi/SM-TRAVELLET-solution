-- Thèmes saisonniers récurrents : un réglage par thème (activé + message).
-- Les DATES ne sont plus saisies : elles sont calculées dans le code (récurrence annuelle,
-- décalage ~11 j/an pour Ramadan et les Aïd). Remplace le modèle mono-thème de la migration 105.
CREATE TABLE IF NOT EXISTS site_theme_prefs (
  theme_key   TEXT PRIMARY KEY,
  enabled     BOOLEAN NOT NULL DEFAULT FALSE,
  message     TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Thèmes récurrents activés par défaut (la rentrée reste désactivée).
INSERT INTO site_theme_prefs (theme_key, enabled) VALUES
  ('fin-annee', TRUE),
  ('ramadan',   TRUE),
  ('aid-fitr',  TRUE),
  ('aid-kebir', TRUE),
  ('rentree',   FALSE)
ON CONFLICT (theme_key) DO NOTHING;
