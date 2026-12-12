-- Gouvernorat tunisien de l'étudiant (liste fermée de 24), demandé à l'onboarding si le pays de résidence est la Tunisie.
ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS governorate VARCHAR(40);
