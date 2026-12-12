-- « En attente » : tout le dossier d'un étudiant est mis en pause jusqu'à une date (ex. accepté, visa dans 4 mois).
-- Une seule mise en attente active par étudiant ; l'historique est conservé (fin : reprise manuelle ou date atteinte).
CREATE TABLE IF NOT EXISTS student_holds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  until_on DATE NOT NULL,
  reason TEXT NOT NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reminder_sent_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  ended_by UUID REFERENCES users(id) ON DELETE SET NULL,
  end_kind VARCHAR(10) CHECK (end_kind IN ('RESUMED', 'EXPIRED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS student_holds_one_active ON student_holds (student_id) WHERE ended_at IS NULL;

-- Dossier refusé « Reporté » : la date de nouvelle tentative est atteinte, admin + conseiller + gestionnaire prévenus une fois.
ALTER TABLE university_applications ADD COLUMN IF NOT EXISTS retry_due_notified_at TIMESTAMPTZ;
