-- 0002_rls.sql
-- Permissões do papel da aplicação e políticas por linha.
-- Papéis de negócio: cliente, operacao, financeiro, admin. 'sistema' é usado apenas por
-- serviços do servidor depois de checar a autorização no código (varredor, webhooks, aquisição).

GRANT USAGE ON SCHEMA public, app TO laplace_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO laplace_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO laplace_app;

-- Catálogo e configuração: leitura pública, escrita só por operação/admin.
GRANT SELECT ON plans, resource_types, plan_requirements, resources, maintenance_windows,
  price_table_versions, price_items, cancellation_policies, business_settings, allowed_transitions TO laplace_app;
GRANT INSERT, UPDATE ON resources, maintenance_windows, price_table_versions, price_items, business_settings TO laplace_app;

GRANT SELECT, INSERT, UPDATE ON users, sessions, auth_tokens, bookings, booking_upgrades, allocations,
  charges, payment_events, reconciliation_cases, refunds, visits TO laplace_app;
GRANT SELECT, INSERT ON demo_mailbox, audit_log TO laplace_app;

-- ---------------------------------------------------------------------------
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY users_self_or_staff ON users
  USING (id = app.current_user_id() OR app.has_role('operacao', 'financeiro'))
  WITH CHECK (app.has_role());   -- cadastro e alterações passam pelo serviço de identidade

ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY sessions_owner ON sessions
  USING (user_id = app.current_user_id() OR app.has_role())
  WITH CHECK (app.has_role());

ALTER TABLE auth_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY auth_tokens_system ON auth_tokens USING (app.has_role()) WITH CHECK (app.has_role());

ALTER TABLE demo_mailbox ENABLE ROW LEVEL SECURITY;
CREATE POLICY demo_mailbox_system ON demo_mailbox USING (app.has_role()) WITH CHECK (app.has_role());

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_read_staff ON audit_log FOR SELECT USING (app.has_role('financeiro', 'operacao'));
CREATE POLICY audit_insert_any_authenticated ON audit_log FOR INSERT
  WITH CHECK (app.current_role() <> 'anonimo');

-- Reservas: o cliente vê apenas as suas; operação e financeiro veem todas.
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
CREATE POLICY bookings_read ON bookings FOR SELECT
  USING (customer_id = app.current_user_id() OR app.has_role('operacao', 'financeiro'));
CREATE POLICY bookings_write ON bookings FOR INSERT WITH CHECK (app.has_role());
CREATE POLICY bookings_update ON bookings FOR UPDATE USING (app.has_role('operacao')) WITH CHECK (app.has_role('operacao'));

ALTER TABLE booking_upgrades ENABLE ROW LEVEL SECURITY;
CREATE POLICY upgrades_read ON booking_upgrades FOR SELECT
  USING (EXISTS (SELECT 1 FROM bookings b WHERE b.id = booking_id) );
CREATE POLICY upgrades_write ON booking_upgrades FOR ALL USING (app.has_role('operacao')) WITH CHECK (app.has_role('operacao'));

ALTER TABLE allocations ENABLE ROW LEVEL SECURITY;
CREATE POLICY allocations_read ON allocations FOR SELECT
  USING (EXISTS (SELECT 1 FROM bookings b WHERE b.id = booking_id));
CREATE POLICY allocations_write ON allocations FOR ALL USING (app.has_role()) WITH CHECK (app.has_role());

-- Cobranças: visíveis ao dono da reserva e ao financeiro/operação. Escrita só pelo sistema.
ALTER TABLE charges ENABLE ROW LEVEL SECURITY;
CREATE POLICY charges_read ON charges FOR SELECT
  USING (EXISTS (SELECT 1 FROM bookings b WHERE b.id = booking_id));
CREATE POLICY charges_write ON charges FOR ALL USING (app.has_role('financeiro')) WITH CHECK (app.has_role('financeiro'));

ALTER TABLE payment_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_events_finance ON payment_events FOR ALL
  USING (app.has_role('financeiro')) WITH CHECK (app.has_role());

ALTER TABLE reconciliation_cases ENABLE ROW LEVEL SECURITY;
CREATE POLICY reconciliation_finance ON reconciliation_cases FOR ALL
  USING (app.has_role('financeiro')) WITH CHECK (app.has_role('financeiro'));

ALTER TABLE refunds ENABLE ROW LEVEL SECURITY;
CREATE POLICY refunds_read ON refunds FOR SELECT
  USING (EXISTS (SELECT 1 FROM charges c WHERE c.id = charge_id));
CREATE POLICY refunds_write ON refunds FOR ALL USING (app.has_role('financeiro')) WITH CHECK (app.has_role('financeiro'));

ALTER TABLE visits ENABLE ROW LEVEL SECURITY;
CREATE POLICY visits_read ON visits FOR SELECT
  USING (EXISTS (SELECT 1 FROM bookings b WHERE b.id = booking_id));
CREATE POLICY visits_write ON visits FOR ALL USING (app.has_role('operacao')) WITH CHECK (app.has_role('operacao'));

-- Catálogo: leitura para todos, escrita para operação.
ALTER TABLE resources ENABLE ROW LEVEL SECURITY;
CREATE POLICY resources_read ON resources FOR SELECT USING (true);
CREATE POLICY resources_write ON resources FOR ALL USING (app.has_role('operacao')) WITH CHECK (app.has_role('operacao'));

ALTER TABLE maintenance_windows ENABLE ROW LEVEL SECURITY;
CREATE POLICY maintenance_read ON maintenance_windows FOR SELECT USING (true);
CREATE POLICY maintenance_write ON maintenance_windows FOR ALL USING (app.has_role('operacao')) WITH CHECK (app.has_role('operacao'));

ALTER TABLE price_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY price_items_read ON price_items FOR SELECT USING (true);
CREATE POLICY price_items_write ON price_items FOR ALL USING (app.has_role()) WITH CHECK (app.has_role());

ALTER TABLE price_table_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY price_versions_read ON price_table_versions FOR SELECT USING (true);
CREATE POLICY price_versions_write ON price_table_versions FOR ALL USING (app.has_role()) WITH CHECK (app.has_role());
