-- Genre de l'étudiant (MALE / FEMALE) : demandé à l'onboarding, modifiable par l'équipe. Vide pour les anciens comptes.
ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS gender VARCHAR(10);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'student_profiles_gender_check') THEN
    ALTER TABLE student_profiles ADD CONSTRAINT student_profiles_gender_check CHECK (gender IS NULL OR gender IN ('MALE', 'FEMALE'));
  END IF;
END $$;
