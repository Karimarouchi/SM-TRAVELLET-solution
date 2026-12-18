-- Date de référence modifiable par thème : si renseignée, elle remplace l'ancre codée en dur.
-- La récurrence (dates fixes ou ~11 j/an) repart alors de cette date choisie par l'admin.
ALTER TABLE site_theme_prefs
  ADD COLUMN IF NOT EXISTS anchor_start DATE,
  ADD COLUMN IF NOT EXISTS anchor_end   DATE;
