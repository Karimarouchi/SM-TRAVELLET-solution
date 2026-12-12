-- Conversations WhatsApp « terminées » (motif obligatoire) : elles sortent des attentes et des temps de réponse,
-- et se rouvrent seules si le client pose une vraie question. L'historique reste dans whatsapp_closures.
ALTER TABLE whatsapp_contacts
  ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS closed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS closed_reason VARCHAR(20),
  ADD COLUMN IF NOT EXISTS closed_follow_up_on DATE;

CREATE TABLE IF NOT EXISTS whatsapp_closures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID NOT NULL REFERENCES whatsapp_contacts(id) ON DELETE CASCADE,
  reason VARCHAR(20) NOT NULL CHECK (reason IN ('RESOLVED', 'NOT_INTERESTED', 'TOO_EXPENSIVE', 'WENT_ELSEWHERE', 'LATER', 'OFF_TARGET', 'REGISTERED', 'NO_FOLLOWUP')),
  owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
  closed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  auto BOOLEAN NOT NULL DEFAULT FALSE,
  follow_up_on DATE,
  closed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reopened_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_whatsapp_closures_contact ON whatsapp_closures (contact_id, closed_at DESC);
CREATE INDEX IF NOT EXISTS idx_whatsapp_closures_closed_at ON whatsapp_closures (closed_at DESC);
