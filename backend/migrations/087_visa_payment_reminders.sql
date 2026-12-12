-- Rappels de date limite du paiement visa (tranche 2) : date limite déjà rappelée, pour ne rien envoyer deux fois.
ALTER TABLE payment_plans ADD COLUMN IF NOT EXISTS t2_remind_d2_for DATE;
ALTER TABLE payment_plans ADD COLUMN IF NOT EXISTS t2_remind_d0_for DATE;
