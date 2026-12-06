-- Research Experts payment integration with existing Orbit student payment providers and wallet.
ALTER TABLE research_expert_applications ADD COLUMN activation_payment_method TEXT;
ALTER TABLE research_orders ADD COLUMN payment_method TEXT;
ALTER TABLE research_orders ADD COLUMN wallet_credited_at TEXT;

CREATE INDEX IF NOT EXISTS idx_research_orders_payment_method ON research_orders(payment_method);
