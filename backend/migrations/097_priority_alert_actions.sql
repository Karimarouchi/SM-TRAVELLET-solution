-- « Reporter » / « Terminer » sur les actions prioritaires (admin, managers, gestionnaires de dossiers).
-- Chacun a ses propres choix : si le gestionnaire reporte, l'admin continue de voir l'alerte.
CREATE TABLE IF NOT EXISTS priority_alert_actions (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  alert_key TEXT NOT NULL,
  action VARCHAR(10) NOT NULL CHECK (action IN ('SNOOZE', 'DONE')),
  return_on DATE,
  signature INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, alert_key)
);
