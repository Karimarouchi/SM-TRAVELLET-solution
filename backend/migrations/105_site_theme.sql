-- Thème saisonnier de la vitrine (déco de fête activable par période).
-- Table à ligne unique : un seul thème piloté à la fois (extensible via theme_key).
CREATE TABLE IF NOT EXISTS site_theme (
  id          BOOLEAN PRIMARY KEY DEFAULT TRUE,
  theme_key   TEXT NOT NULL DEFAULT 'fin-annee',
  enabled     BOOLEAN NOT NULL DEFAULT FALSE,
  starts_on   DATE,
  ends_on     DATE,
  message     TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT site_theme_singleton CHECK (id)
);

INSERT INTO site_theme (id) VALUES (TRUE) ON CONFLICT (id) DO NOTHING;
