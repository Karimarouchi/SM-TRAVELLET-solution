-- Vocabulaire unique : « Gestionnaire de dossiers » (historique et notifications déjà enregistrés).
UPDATE application_history
SET comment = REPLACE(REPLACE(REPLACE(REPLACE(comment,
  'Responsable Dossier Visa', 'Gestionnaire de dossiers'),
  'Responsables Dossier', 'Gestionnaires de dossiers'),
  'Responsable Dossier', 'Gestionnaire de dossiers'),
  'Responsable dossier', 'Gestionnaire de dossiers')
WHERE comment LIKE '%Responsable%';

UPDATE notifications
SET title = REPLACE(REPLACE(REPLACE(title, 'Responsable Dossier Visa', 'Gestionnaire de dossiers'), 'Responsable Dossier', 'Gestionnaire de dossiers'), 'Responsable dossier', 'Gestionnaire de dossiers'),
    body = REPLACE(REPLACE(REPLACE(body, 'Responsable Dossier Visa', 'Gestionnaire de dossiers'), 'Responsable Dossier', 'Gestionnaire de dossiers'), 'Responsable dossier', 'Gestionnaire de dossiers')
WHERE title LIKE '%Responsable%' OR body LIKE '%Responsable%';
