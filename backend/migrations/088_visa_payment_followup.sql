-- Relance du conseiller quand l'étudiant accepté n'a pas réglé la tranche visa :
-- dernier contact, date de relance choisie, et dernière alerte envoyée.
ALTER TABLE university_applications ADD COLUMN IF NOT EXISTS payment_contacted_at TIMESTAMPTZ;
ALTER TABLE university_applications ADD COLUMN IF NOT EXISTS payment_followup_on DATE;
ALTER TABLE university_applications ADD COLUMN IF NOT EXISTS payment_followup_notified_at TIMESTAMPTZ;
