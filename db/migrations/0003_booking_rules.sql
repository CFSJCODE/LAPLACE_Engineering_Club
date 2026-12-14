-- 0003_booking_rules.sql
-- Regras adicionais de reserva.

-- Uma diária cobre uma pessoa: no máximo uma reserva viva por cliente e data comercial.
CREATE UNIQUE INDEX bookings_one_live_per_customer_day ON bookings (customer_id, business_date)
  WHERE status IN ('aguardando_pagamento', 'confirmada', 'em_uso');

-- Chave de idempotência do pedido de bloqueio (reenvio do mesmo formulário não cria outra reserva).
ALTER TABLE bookings ADD COLUMN request_key text;
CREATE UNIQUE INDEX bookings_request_key ON bookings (customer_id, request_key) WHERE request_key IS NOT NULL;

-- Visitas afetadas por manutenção ficam visíveis na agenda.
CREATE TABLE booking_alerts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id  uuid NOT NULL REFERENCES bookings (id),
  kind        text NOT NULL CHECK (kind IN ('manutencao')),
  message     text NOT NULL,
  maintenance_id uuid REFERENCES maintenance_windows (id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE UNIQUE INDEX booking_alerts_once ON booking_alerts (booking_id, maintenance_id);

GRANT SELECT, INSERT, UPDATE ON booking_alerts TO laplace_app;
ALTER TABLE booking_alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY booking_alerts_read ON booking_alerts FOR SELECT
  USING (EXISTS (SELECT 1 FROM bookings b WHERE b.id = booking_id));
CREATE POLICY booking_alerts_write ON booking_alerts FOR ALL
  USING (app.has_role('operacao')) WITH CHECK (app.has_role('operacao'));

-- Ao abrir uma manutenção, sinaliza as reservas vivas que usam o recurso no período.
CREATE FUNCTION app.flag_maintenance_conflicts() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
BEGIN
  INSERT INTO booking_alerts (booking_id, kind, message, maintenance_id)
  SELECT DISTINCT a.booking_id, 'manutencao',
         format('%s entrou em manutenção (%s). Contate o cliente e ofereça troca ou cancelamento.', r.code, NEW.reason),
         NEW.id
    FROM allocations a
    JOIN resources r ON r.id = a.resource_id
   WHERE a.resource_id = NEW.resource_id
     AND a.status IN ('bloqueada', 'ativa')
     AND a.business_date BETWEEN NEW.starts_on AND NEW.ends_on
  ON CONFLICT DO NOTHING;

  UPDATE bookings b SET maintenance_alert = true, updated_at = now()
   WHERE EXISTS (SELECT 1 FROM booking_alerts x WHERE x.booking_id = b.id AND x.maintenance_id = NEW.id);
  RETURN NEW;
END $$;

CREATE TRIGGER maintenance_flags AFTER INSERT ON maintenance_windows
  FOR EACH ROW EXECUTE FUNCTION app.flag_maintenance_conflicts();
