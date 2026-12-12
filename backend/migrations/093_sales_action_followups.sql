-- Actions du conseiller « contactées » : l'action disparaît de « À traiter maintenant » et revient le lendemain
-- de la date choisie si la situation n'est pas réglée (onboarding, sans candidature, refus, passeport, retard de paiement).
CREATE TABLE IF NOT EXISTS sales_action_followups (
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action_key VARCHAR(40) NOT NULL,
  contacted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  contacted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  followup_on DATE NOT NULL,
  PRIMARY KEY (student_id, action_key)
);
