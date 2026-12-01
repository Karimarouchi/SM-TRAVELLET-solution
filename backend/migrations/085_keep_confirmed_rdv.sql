-- Correctif : des candidatures ont été attribuées automatiquement à un autre Responsable Dossier que celui
-- confirmé par le conseiller pour l'entretien. Elles reviennent au RDV confirmé (compte actif), sauf si un
-- administrateur a réattribué la candidature à la main.
WITH wrong AS (
  SELECT ua.id, ua.student_id, ua.status, si.rdv_id, TRIM(u.prenom || ' ' || u.nom) AS rdv_name
  FROM university_applications ua
  JOIN student_interviews si ON si.student_id = ua.student_id AND si.country_id = ua.country_id
  JOIN users u ON u.id = si.rdv_id AND u.is_active IS NOT FALSE
  WHERE si.confirmed_at IS NOT NULL
    AND ua.assigned_rdv_id IS NOT NULL
    AND ua.assigned_rdv_id <> si.rdv_id
    AND ua.status NOT IN ('CLOSED', 'REJECTED', 'POSTPONED')
    AND NOT EXISTS (
      SELECT 1 FROM application_history h
      WHERE h.application_id = ua.id AND (h.comment LIKE 'Dossier réattribué à %' OR h.comment LIKE 'Dossier transféré à %')
    )
), fixed AS (
  UPDATE university_applications ua SET assigned_rdv_id = wrong.rdv_id, updated_at = NOW()
  FROM wrong WHERE ua.id = wrong.id
  RETURNING ua.id
)
INSERT INTO application_history (application_id, student_id, old_status, new_status, comment)
SELECT wrong.id, wrong.student_id, wrong.status, wrong.status,
       'Correction : dossier rendu à ' || wrong.rdv_name || ', Responsable Dossier confirmé par le conseiller.'
FROM wrong JOIN fixed ON fixed.id = wrong.id;
