-- 0001_base.sql
-- Núcleo do domínio: identidade, catálogo, preços, reservas, alocações, pagamentos e visitas.
-- Convenções: valores em centavos (integer), datas comerciais em `date` (America/Sao_Paulo),
-- instantes absolutos em `timestamptz`. Situações em português, com CHECK explícito.

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE SCHEMA IF NOT EXISTS app;

-- ---------------------------------------------------------------------------
-- Contexto da requisição (equivalente local de auth.uid() do Supabase).
-- O servidor define estes parâmetros por transação com set_config(..., true).
-- O papel laplace_app nunca é exposto ao navegador.
-- ---------------------------------------------------------------------------
CREATE FUNCTION app.current_user_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.user_id', true), '')::uuid
$$;

CREATE FUNCTION app.current_role() RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT coalesce(nullif(current_setting('app.role', true), ''), 'anonimo')
$$;

-- has_role() sem argumentos = somente admin/sistema.
CREATE FUNCTION app.has_role(VARIADIC roles text[] DEFAULT '{}') RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT app.current_role() = ANY(roles) OR app.current_role() IN ('admin', 'sistema')
$$;

-- ---------------------------------------------------------------------------
-- Identidade e permissões
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email             text NOT NULL CHECK (email = lower(email) AND position('@' IN email) > 1),
  full_name         text NOT NULL CHECK (length(full_name) BETWEEN 2 AND 120),
  password_hash     text NOT NULL,
  role              text NOT NULL DEFAULT 'cliente'
                    CHECK (role IN ('cliente', 'operacao', 'financeiro', 'admin')),
  email_verified_at timestamptz,
  mfa_required      boolean NOT NULL DEFAULT false,
  is_demo           boolean NOT NULL DEFAULT false,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_requires_mfa_flag CHECK (role <> 'admin' OR mfa_required)
);
CREATE UNIQUE INDEX users_email_key ON users (email);

CREATE TABLE sessions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  user_agent  text
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE auth_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('verificar_email', 'redefinir_senha')),
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_tokens_user_idx ON auth_tokens (user_id, kind);

-- Caixa de saída simulada: no ambiente de demonstração os e-mails não saem da máquina.
CREATE TABLE demo_mailbox (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  to_email    text NOT NULL,
  subject     text NOT NULL,
  body        text NOT NULL,
  action_url  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id    uuid REFERENCES users (id),
  actor_role  text NOT NULL,
  action      text NOT NULL,
  entity      text NOT NULL,
  entity_id   text,
  data        jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_entity_idx ON audit_log (entity, entity_id);

-- ---------------------------------------------------------------------------
-- Configuração operacional (editável sem alterar código)
-- ---------------------------------------------------------------------------
CREATE TABLE business_settings (
  id              boolean PRIMARY KEY DEFAULT true CHECK (id),
  timezone        text NOT NULL DEFAULT 'America/Sao_Paulo',
  opens_at        time NOT NULL DEFAULT '09:00',
  closes_at       time NOT NULL DEFAULT '18:00',
  open_weekdays   smallint[] NOT NULL DEFAULT '{1,2,3,4,5}',   -- ISO: 1 = segunda
  hold_minutes    integer NOT NULL DEFAULT 10 CHECK (hold_minutes BETWEEN 1 AND 60),
  booking_horizon_days integer NOT NULL DEFAULT 60 CHECK (booking_horizon_days > 0),
  CHECK (opens_at < closes_at)
);

-- ---------------------------------------------------------------------------
-- Catálogo
-- ---------------------------------------------------------------------------
CREATE TABLE plans (
  code         text PRIMARY KEY CHECK (code IN ('projeto', 'bancada', 'instrumentacao')),
  name         text NOT NULL,
  tier         smallint NOT NULL UNIQUE CHECK (tier BETWEEN 1 AND 3),
  purpose      text NOT NULL,
  includes     text[] NOT NULL
);

CREATE TABLE resource_types (
  code        text PRIMARY KEY,
  name        text NOT NULL,
  is_station  boolean NOT NULL DEFAULT false
);

-- Recursos exclusivos que um plano exige além da estação.
CREATE TABLE plan_requirements (
  plan_code           text NOT NULL REFERENCES plans (code),
  resource_type_code  text NOT NULL REFERENCES resource_types (code),
  quantity            smallint NOT NULL DEFAULT 1 CHECK (quantity > 0),
  PRIMARY KEY (plan_code, resource_type_code)
);

CREATE TABLE resources (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code                text NOT NULL UNIQUE CHECK (code ~ '^[A-Z]{2,4}-[0-9]{2}$'),
  type_code           text NOT NULL REFERENCES resource_types (code),
  name                text NOT NULL,
  description         text NOT NULL DEFAULT '',
  -- Para estações: o plano mais alto que a estação comporta (ex.: estação de projeto não tem bancada).
  max_plan_tier       smallint CHECK (max_plan_tier BETWEEN 1 AND 3),
  authorized_software text[] NOT NULL DEFAULT '{}',
  restrictions        text NOT NULL DEFAULT '',
  active              boolean NOT NULL DEFAULT true,
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX resources_type_idx ON resources (type_code) WHERE active;

-- Janelas de manutenção por data comercial (inclusivas).
CREATE TABLE maintenance_windows (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id  uuid NOT NULL REFERENCES resources (id),
  starts_on    date NOT NULL,
  ends_on      date NOT NULL,
  reason       text NOT NULL,
  created_by   uuid REFERENCES users (id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  closed_at    timestamptz,
  CHECK (starts_on <= ends_on)
);
CREATE INDEX maintenance_windows_resource_idx ON maintenance_windows USING gist (resource_id, daterange(starts_on, ends_on, '[]'));

-- ---------------------------------------------------------------------------
-- Preços versionados (hipóteses editáveis)
-- ---------------------------------------------------------------------------
CREATE TABLE price_table_versions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label       text NOT NULL,
  valid_from  timestamptz NOT NULL,
  note        text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE price_items (
  version_id    uuid NOT NULL REFERENCES price_table_versions (id),
  plan_code     text NOT NULL REFERENCES plans (code),
  amount_cents  integer NOT NULL CHECK (amount_cents > 0),
  PRIMARY KEY (version_id, plan_code)
);

CREATE TABLE cancellation_policies (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version               text NOT NULL UNIQUE,
  summary               text NOT NULL,
  full_refund_hours_before integer NOT NULL CHECK (full_refund_hours_before >= 0),
  valid_from            timestamptz NOT NULL
);

-- ---------------------------------------------------------------------------
-- Reservas, alocações e upgrades
-- ---------------------------------------------------------------------------
CREATE SEQUENCE booking_code_seq START 1001;

CREATE TABLE bookings (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code                text NOT NULL UNIQUE DEFAULT ('LAP-' || nextval('booking_code_seq')),
  customer_id         uuid NOT NULL REFERENCES users (id),
  station_id          uuid NOT NULL REFERENCES resources (id),
  business_date       date NOT NULL,
  plan_code           text NOT NULL REFERENCES plans (code),          -- plano atual (muda com upgrade)
  original_plan_code  text NOT NULL REFERENCES plans (code),
  price_version_id    uuid NOT NULL REFERENCES price_table_versions (id),
  base_amount_cents   integer NOT NULL CHECK (base_amount_cents > 0),
  status              text NOT NULL DEFAULT 'aguardando_pagamento'
                      CHECK (status IN ('aguardando_pagamento', 'confirmada', 'em_uso', 'concluida', 'expirada', 'cancelada')),
  hold_expires_at     timestamptz NOT NULL,
  policy_id           uuid NOT NULL REFERENCES cancellation_policies (id),
  policy_accepted_at  timestamptz NOT NULL,
  maintenance_alert   boolean NOT NULL DEFAULT false,
  cancel_reason       text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  confirmed_at        timestamptz,
  cancelled_at        timestamptz,
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bookings_customer_idx ON bookings (customer_id, business_date DESC);
CREATE INDEX bookings_date_idx ON bookings (business_date, status);
CREATE INDEX bookings_hold_idx ON bookings (hold_expires_at) WHERE status = 'aguardando_pagamento';

CREATE TABLE booking_upgrades (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id           uuid NOT NULL REFERENCES bookings (id),
  from_plan_code       text NOT NULL REFERENCES plans (code),
  to_plan_code         text NOT NULL REFERENCES plans (code),
  target_amount_cents  integer NOT NULL CHECK (target_amount_cents > 0),
  credit_cents         integer NOT NULL CHECK (credit_cents >= 0),
  additional_cents     integer NOT NULL CHECK (additional_cents >= 0),
  status               text NOT NULL DEFAULT 'pendente'
                       CHECK (status IN ('pendente', 'aplicado', 'recusado', 'expirado')),
  idempotency_key      text NOT NULL UNIQUE,
  expires_at           timestamptz NOT NULL,
  created_by           uuid REFERENCES users (id),
  created_at           timestamptz NOT NULL DEFAULT now(),
  applied_at           timestamptz,
  CHECK (additional_cents = greatest(0, target_amount_cents - credit_cents))
);
-- Um mesmo upgrade (reserva + plano de destino) não pode estar pendente ou aplicado duas vezes.
CREATE UNIQUE INDEX booking_upgrades_once ON booking_upgrades (booking_id, to_plan_code)
  WHERE status IN ('pendente', 'aplicado');

CREATE TABLE allocations (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id     uuid NOT NULL REFERENCES bookings (id),
  upgrade_id     uuid REFERENCES booking_upgrades (id),
  resource_id    uuid NOT NULL REFERENCES resources (id),
  business_date  date NOT NULL,
  status         text NOT NULL CHECK (status IN ('bloqueada', 'ativa', 'liberada')),
  expires_at     timestamptz,              -- somente para 'bloqueada'
  release_reason text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  released_at    timestamptz,
  CHECK (status <> 'bloqueada' OR expires_at IS NOT NULL),
  CHECK (status <> 'liberada' OR released_at IS NOT NULL)
);
-- GARANTIA CENTRAL: um recurso tem no máximo uma alocação viva (bloqueada ou ativa) por data comercial.
CREATE UNIQUE INDEX allocations_one_live_per_resource_day
  ON allocations (resource_id, business_date)
  WHERE status IN ('bloqueada', 'ativa');
CREATE INDEX allocations_booking_idx ON allocations (booking_id);

-- ---------------------------------------------------------------------------
-- Pagamentos
-- ---------------------------------------------------------------------------
CREATE TABLE charges (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id          uuid NOT NULL REFERENCES bookings (id),
  upgrade_id          uuid REFERENCES booking_upgrades (id),
  purpose             text NOT NULL CHECK (purpose IN ('diaria', 'upgrade')),
  method              text NOT NULL CHECK (method IN ('pix', 'cartao')),
  amount_cents        integer NOT NULL CHECK (amount_cents > 0),
  currency            text NOT NULL DEFAULT 'BRL' CHECK (currency = 'BRL'),
  status              text NOT NULL DEFAULT 'pendente'
                      CHECK (status IN ('pendente', 'paga', 'recusada', 'expirada', 'em_conciliacao', 'estorno_pendente', 'estornada')),
  provider            text NOT NULL,
  provider_charge_id  text NOT NULL,
  idempotency_key     text NOT NULL UNIQUE,
  expires_at          timestamptz NOT NULL,
  paid_at             timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_charge_id),
  CHECK ((purpose = 'upgrade') = (upgrade_id IS NOT NULL))
);
CREATE INDEX charges_booking_idx ON charges (booking_id);
-- Uma única cobrança pendente por reserva e finalidade: reenvio não gera cobrança duplicada.
CREATE UNIQUE INDEX charges_one_pending ON charges (booking_id, purpose, coalesce(upgrade_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE status = 'pendente';

CREATE TABLE payment_events (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider           text NOT NULL,
  provider_event_id  text NOT NULL,
  event_type         text NOT NULL,
  charge_id          uuid REFERENCES charges (id),
  payload            jsonb NOT NULL,
  received_at        timestamptz NOT NULL DEFAULT now(),
  outcome            text NOT NULL,
  UNIQUE (provider, provider_event_id)
);

CREATE TABLE reconciliation_cases (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  charge_id    uuid NOT NULL REFERENCES charges (id),
  reason       text NOT NULL CHECK (reason IN ('pagamento_tardio', 'valor_divergente', 'reserva_cancelada', 'estorno')),
  status       text NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'resolvido')),
  details      text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  resolved_at  timestamptz,
  resolved_by  uuid REFERENCES users (id)
);
CREATE UNIQUE INDEX reconciliation_one_open ON reconciliation_cases (charge_id, reason) WHERE status = 'aberto';

CREATE TABLE refunds (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  charge_id     uuid NOT NULL REFERENCES charges (id),
  amount_cents  integer NOT NULL CHECK (amount_cents > 0),
  status        text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'confirmado')),
  reason        text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  confirmed_at  timestamptz
);
CREATE UNIQUE INDEX refunds_one_per_charge ON refunds (charge_id);

-- ---------------------------------------------------------------------------
-- Visitas (estado próprio, separado da reserva e do pagamento)
-- ---------------------------------------------------------------------------
CREATE TABLE visits (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id             uuid NOT NULL UNIQUE REFERENCES bookings (id),
  status                 text NOT NULL DEFAULT 'agendada' CHECK (status IN ('agendada', 'em_andamento', 'encerrada', 'nao_realizada')),
  equipment_checked_at   timestamptz,
  equipment_checked_by   uuid REFERENCES users (id),
  checked_in_at          timestamptz,
  checked_in_by          uuid REFERENCES users (id),
  checked_out_at         timestamptz,
  checked_out_by         uuid REFERENCES users (id),
  notes                  text NOT NULL DEFAULT '',
  CHECK (status <> 'em_andamento' OR checked_in_at IS NOT NULL),
  CHECK (status <> 'encerrada' OR checked_out_at IS NOT NULL)
);

-- ---------------------------------------------------------------------------
-- Transições de estado permitidas (defesa no banco, espelhando src/domain/states.ts)
-- ---------------------------------------------------------------------------
CREATE TABLE allowed_transitions (
  machine  text NOT NULL,
  from_st  text NOT NULL,
  to_st    text NOT NULL,
  PRIMARY KEY (machine, from_st, to_st)
);

INSERT INTO allowed_transitions (machine, from_st, to_st) VALUES
  ('reserva', 'aguardando_pagamento', 'confirmada'),
  ('reserva', 'aguardando_pagamento', 'expirada'),
  ('reserva', 'aguardando_pagamento', 'cancelada'),
  ('reserva', 'confirmada', 'em_uso'),
  ('reserva', 'confirmada', 'cancelada'),
  ('reserva', 'em_uso', 'concluida'),
  ('cobranca', 'pendente', 'paga'),
  ('cobranca', 'pendente', 'recusada'),
  ('cobranca', 'pendente', 'expirada'),
  ('cobranca', 'pendente', 'em_conciliacao'),
  ('cobranca', 'expirada', 'em_conciliacao'),
  ('cobranca', 'recusada', 'em_conciliacao'),
  ('cobranca', 'paga', 'estorno_pendente'),
  ('cobranca', 'em_conciliacao', 'estorno_pendente'),
  ('cobranca', 'estorno_pendente', 'estornada'),
  ('visita', 'agendada', 'em_andamento'),
  ('visita', 'agendada', 'nao_realizada'),
  ('visita', 'em_andamento', 'encerrada');

CREATE FUNCTION app.enforce_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT EXISTS (
      SELECT 1 FROM allowed_transitions
      WHERE machine = TG_ARGV[0] AND from_st = OLD.status AND to_st = NEW.status
    ) THEN
      RAISE EXCEPTION 'Transição não permitida em %: % -> %', TG_ARGV[0], OLD.status, NEW.status
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER bookings_transition BEFORE UPDATE OF status ON bookings
  FOR EACH ROW EXECUTE FUNCTION app.enforce_transition('reserva');
CREATE TRIGGER charges_transition BEFORE UPDATE OF status ON charges
  FOR EACH ROW EXECUTE FUNCTION app.enforce_transition('cobranca');
CREATE TRIGGER visits_transition BEFORE UPDATE OF status ON visits
  FOR EACH ROW EXECUTE FUNCTION app.enforce_transition('visita');

-- Alocação liberada nunca volta a valer (pagamento tardio não reativa vaga).
CREATE FUNCTION app.allocations_no_revival() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'liberada' AND NEW.status <> 'liberada' THEN
    RAISE EXCEPTION 'Alocação liberada não pode ser reativada' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status = 'ativa' AND NEW.status = 'bloqueada' THEN
    RAISE EXCEPTION 'Alocação ativa não volta a bloqueio' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER allocations_no_revival BEFORE UPDATE OF status ON allocations
  FOR EACH ROW EXECUTE FUNCTION app.allocations_no_revival();

-- ---------------------------------------------------------------------------
-- Expiração de bloqueios: chamada antes de cada aquisição, na leitura de
-- disponibilidade e por um varredor periódico no servidor. Não depende do navegador.
-- ---------------------------------------------------------------------------
CREATE FUNCTION app.release_expired_holds() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, app AS $$
DECLARE
  n integer := 0;
  m integer := 0;
BEGIN
  WITH expired AS (
    UPDATE bookings SET status = 'expirada', updated_at = now()
    WHERE status = 'aguardando_pagamento' AND hold_expires_at <= now()
    RETURNING id
  )
  UPDATE allocations a
     SET status = 'liberada', released_at = now(), release_reason = 'bloqueio_expirado', expires_at = NULL
    FROM expired e
   WHERE a.booking_id = e.id AND a.status = 'bloqueada';
  GET DIAGNOSTICS n = ROW_COUNT;

  UPDATE booking_upgrades SET status = 'expirado'
   WHERE status = 'pendente' AND expires_at <= now();

  UPDATE allocations
     SET status = 'liberada', released_at = now(), release_reason = 'bloqueio_expirado', expires_at = NULL
   WHERE status = 'bloqueada' AND expires_at <= now();
  GET DIAGNOSTICS m = ROW_COUNT;

  UPDATE charges SET status = 'expirada', updated_at = now()
   WHERE status = 'pendente' AND expires_at <= now();

  RETURN n + m;
END $$;
