-- Import des anciens étudiants (années passées, fichier Excel) : uniquement pour que les statistiques
-- soient complètes. Ils n'ont ni compte de connexion, ni conseiller, ni gestionnaire, et ne déclenchent
-- aucune alerte. Un import peut être annulé en entier (lot).
CREATE TABLE IF NOT EXISTS student_import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name TEXT,
  row_count INT NOT NULL DEFAULT 0,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Année de l'étudiant importé (NULL = étudiant normal de la plateforme).
ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS imported_year INT;
ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS import_batch_id UUID REFERENCES student_import_batches(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS student_profiles_import_batch ON student_profiles (import_batch_id) WHERE import_batch_id IS NOT NULL;

-- Université inconnue d'un fichier importé : créée « IMPORT » (non conventionnée, jamais proposée aux étudiants).
ALTER TABLE country_universities ADD COLUMN IF NOT EXISTS import_batch_id UUID REFERENCES student_import_batches(id) ON DELETE SET NULL;
ALTER TABLE country_universities DROP CONSTRAINT IF EXISTS country_universities_source_check;
ALTER TABLE country_universities ADD CONSTRAINT country_universities_source_check CHECK (source IN ('ADMIN', 'STUDENT', 'IMPORT'));
