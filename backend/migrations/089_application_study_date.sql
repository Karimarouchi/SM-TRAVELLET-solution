-- Date à laquelle l'université étudie le dossier (saisie facultative au dépôt) : rappel J-1 au Gestionnaire.
ALTER TABLE university_applications ADD COLUMN IF NOT EXISTS study_date DATE;
ALTER TABLE university_applications ADD COLUMN IF NOT EXISTS study_reminded_for DATE;
