-- Réclamations de commission : un conseiller ou un gestionnaire signale une commission manquante ou erronée.
CREATE TABLE IF NOT EXISTS commission_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id UUID REFERENCES users(id) ON DELETE SET NULL,
  earning_id UUID REFERENCES commission_earnings(id) ON DELETE SET NULL,
  stage VARCHAR(40),
  message TEXT NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED', 'REJECTED')),
  admin_note TEXT,
  resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_commission_claims_user ON commission_claims (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_commission_claims_status ON commission_claims (status, created_at DESC);
