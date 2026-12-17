-- Espace étudiant, après le visa : « Préparer mon départ ».
-- Une ligne par tâche cochée par l'étudiant (la liste des tâches est fixe, définie dans le code),
-- et sa date de départ prévue pour le compte à rebours.
CREATE TABLE IF NOT EXISTS student_departure_items (
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_key VARCHAR(40) NOT NULL,
  done_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (student_id, item_key)
);
ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS departure_on DATE;
