-- Clôture d'un étudiant : il sort complètement du processus (plus aucune liste
-- de travail, plus de pipeline), part à l'archive, et sa connexion est désactivée.
-- Réversible : on efface closed_at pour le réactiver.
ALTER TABLE student_profiles
  ADD COLUMN IF NOT EXISTS closed_at  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS closed_by  UUID REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS closed_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_student_profiles_closed_at ON student_profiles (closed_at);
