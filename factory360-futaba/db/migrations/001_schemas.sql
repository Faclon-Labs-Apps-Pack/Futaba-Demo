-- 001: service schemas and tables (one schema per microservice)
-- Generated from packages/shared/src/schema.js, then reviewed. Keep both in sync.

CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS master;
CREATE SCHEMA IF NOT EXISTS production;
CREATE SCHEMA IF NOT EXISTS quality;
CREATE SCHEMA IF NOT EXISTS weld;
CREATE SCHEMA IF NOT EXISTS logbook;

-- auth-service
CREATE TABLE IF NOT EXISTS auth.users (
  username      text PRIMARY KEY,
  password_hash text NOT NULL,
  display_name  text NOT NULL,
  role          text NOT NULL CHECK (role IN ('planthead','operator','qualitysupervisor','qualityinspector')),
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- master-data-service
CREATE TABLE IF NOT EXISTS master.machines (
  id            text PRIMARY KEY,
  idx           smallint NOT NULL UNIQUE,
  default_name  text NOT NULL,
  name          text NOT NULL,
  area_id       text NOT NULL,
  line_id       text NOT NULL,
  ideal_cycle_s double precision NOT NULL,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    text
);
CREATE TABLE IF NOT EXISTS master.products (
  code       text PRIMARY KEY,
  idx        smallint NOT NULL UNIQUE,
  name       text NOT NULL,
  category   text NOT NULL,
  route      text[] NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);
CREATE TABLE IF NOT EXISTS master.lb_limits (
  machine_id   text NOT NULL REFERENCES master.machines(id),
  product_code text NOT NULL REFERENCES master.products(code),
  overrides    jsonb NOT NULL,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   text,
  PRIMARY KEY (machine_id, product_code)
);
CREATE TABLE IF NOT EXISTS master.gate_limits (
  gate       text PRIMARY KEY,
  overrides  jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);
CREATE TABLE IF NOT EXISTS master.dataset (
  key   text PRIMARY KEY,
  value jsonb NOT NULL
);

-- production-service
CREATE TABLE IF NOT EXISTS production.records (
  id                    integer,
  d                     smallint,
  s                     smallint,
  machine_idx           smallint,
  order_idx             integer,
  operator_idx          smallint,
  pt                    double precision,
  dt                    double precision,
  pdt                   double precision,
  opt                   double precision,
  ict                   double precision,
  ct                    double precision,
  plan                  integer,
  act                   integer,
  good                  integer,
  rej                   integer,
  rw                    integer,
  ms                    integer,
  ts                    timestamptz NOT NULL,
  PRIMARY KEY (id, ts)
);
-- production-service
CREATE TABLE IF NOT EXISTS production.downtime_events (
  id                    integer,
  d                     smallint,
  s                     smallint,
  machine_idx           smallint,
  reason_idx            smallint,
  start_min             integer,
  duration_min          integer,
  order_idx             integer,
  operator_idx          smallint,
  record_id             integer,
  remark                text,
  ts                    timestamptz NOT NULL,
  PRIMARY KEY (id, ts)
);
-- production-service
CREATE TABLE IF NOT EXISTS production.alarms (
  id                    integer,
  d                     smallint,
  s                     smallint,
  h                     smallint,
  machine_idx           smallint,
  catalog_idx           smallint,
  code                  text,
  txt                   text,
  severity              text,
  ack_s                 integer,
  duration_min          integer,
  caused_stop           boolean NOT NULL DEFAULT false,
  active                boolean NOT NULL DEFAULT false,
  raised_ms             timestamptz,
  ts                    timestamptz NOT NULL,
  PRIMARY KEY (id, ts)
);
-- production-service
CREATE TABLE IF NOT EXISTS production.machine_status (
  machine_idx           smallint,
  status                text,
  minutes               double precision,
  reason                text,
  PRIMARY KEY (machine_idx)
);
-- quality-service
CREATE TABLE IF NOT EXISTS quality.orders (
  idx                   integer,
  id                    text,
  product_idx           smallint,
  d                     smallint,
  s                     smallint,
  batch                 text,
  route                 text[],
  plan                  integer,
  act                   integer,
  machines              jsonb,
  wire_kg               double precision,
  planned_qty           integer,
  user_created          boolean NOT NULL DEFAULT false,
  PRIMARY KEY (idx)
);
-- quality-service
CREATE TABLE IF NOT EXISTS quality.inspections (
  id                    integer,
  order_idx             integer,
  stage_idx             smallint,
  area                  text,
  machine_idx           smallint,
  inspected_at          timestamptz,
  d                     smallint,
  s                     smallint,
  inspector             text,
  result                text,
  defect                text,
  failed_param          smallint,
  attempt               smallint,
  approval              text,
  params                jsonb,
  remarks               text,
  user_created          boolean NOT NULL DEFAULT false,
  PRIMARY KEY (id)
);
-- quality-service
CREATE TABLE IF NOT EXISTS quality.rework (
  id                    integer,
  defect_id             text,
  order_idx             integer,
  stage_idx             smallint,
  area                  text,
  inspection_id         integer,
  defect                text,
  machine_idx           smallint,
  rework_machine_idx    smallint,
  activity              text,
  employee              text,
  start_at              timestamptz,
  end_at                timestamptz,
  duration_min          integer,
  reinspection_result   text,
  reinspected_by        text,
  status                text,
  repeat                boolean NOT NULL DEFAULT false,
  d                     smallint,
  remarks               text,
  user_created          boolean NOT NULL DEFAULT false,
  PRIMARY KEY (id)
);
-- weld-service
CREATE TABLE IF NOT EXISTS weld.daily_parameters (
  cell                  smallint,
  d                     smallint,
  units                 integer,
  rejected              integer,
  operating_h           double precision,
  planned_h             double precision,
  arc_h                 double precision,
  current_a             double precision,
  current_sd            double precision,
  voltage_v             double precision,
  voltage_sd            double precision,
  wire_feed             double precision,
  wire_feed_sd          double precision,
  travel_speed          double precision,
  gas_flow              double precision,
  gas_pressure          double precision,
  torch_temp            double precision,
  servo_load            double precision,
  cycle_s               double precision,
  cycle_min             double precision,
  wire_kg               double precision,
  energy_kwh            double precision,
  dev_current           integer,
  dev_voltage           integer,
  dev_wire              integer,
  arc_interruptions     integer,
  spatter_events        integer,
  ts                    timestamptz NOT NULL,
  PRIMARY KEY (cell, d, ts)
);
-- weld-service
CREATE TABLE IF NOT EXISTS weld.wire_changes (
  id                    integer,
  cell                  smallint,
  d                     smallint,
  s                     smallint,
  order_idx             integer,
  operator_idx          smallint,
  prev_batch            text,
  new_batch             text,
  kg                    double precision,
  reason                text,
  changed_at            timestamptz,
  downtime_min          integer,
  PRIMARY KEY (id)
);
-- logbook-service
CREATE TABLE IF NOT EXISTS logbook.sessions (
  id                    text,
  product_id            text,
  product_code          text,
  machine_idx           smallint,
  operator              text,
  started_at            timestamptz,
  d                     smallint,
  status                text,
  user_created          boolean NOT NULL DEFAULT false,
  doc                   jsonb NOT NULL,
  PRIMARY KEY (id)
);
-- logbook-service
CREATE TABLE IF NOT EXISTS logbook.rework (
  id                    text,
  session_id            text,
  product_id            text,
  status                text,
  created_at            timestamptz,
  user_created          boolean NOT NULL DEFAULT false,
  doc                   jsonb NOT NULL,
  PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS records_d_idx        ON production.records (d, machine_idx);
CREATE INDEX IF NOT EXISTS downtime_d_idx       ON production.downtime_events (d, machine_idx);
CREATE INDEX IF NOT EXISTS alarms_d_idx         ON production.alarms (d, machine_idx);
CREATE INDEX IF NOT EXISTS inspections_order_idx ON quality.inspections (order_idx);
CREATE INDEX IF NOT EXISTS rework_order_idx     ON quality.rework (order_idx);
CREATE INDEX IF NOT EXISTS sessions_pid_idx     ON logbook.sessions (product_id);
CREATE INDEX IF NOT EXISTS lbrework_session_idx ON logbook.rework (session_id);
