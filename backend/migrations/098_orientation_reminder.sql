-- Entretien d'orientation : la réunion est passée mais aucune université n'est saisie.
-- Rappel envoyé une seule fois au Gestionnaire de dossiers et à l'admin (remis à zéro si la réunion est reprogrammée).
ALTER TABLE student_interviews ADD COLUMN IF NOT EXISTS choice_reminded_at TIMESTAMPTZ;
