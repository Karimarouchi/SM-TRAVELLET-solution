-- Historique des modifications de la fiche d'un étudiant par l'équipe (admin, conseiller, gestionnaire) :
-- qui, quand, quel champ, ancienne et nouvelle valeur. Visible par l'admin sur la fiche.
CREATE TABLE IF NOT EXISTS student_profile_changes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  changed_by_role VARCHAR(10),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  field_label TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT
);
CREATE INDEX IF NOT EXISTS student_profile_changes_student ON student_profile_changes (student_id, changed_at DESC);
