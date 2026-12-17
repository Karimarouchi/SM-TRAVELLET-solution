-- Espace étudiant : écran de bienvenue montré une seule fois (première visite), quel que soit l'appareil.
ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS welcome_seen_at TIMESTAMPTZ;
