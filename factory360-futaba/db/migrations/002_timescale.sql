-- 002: TimescaleDB features. Runs as a no-op on plain PostgreSQL so local development
-- works without the extension; in Docker/Kubernetes the timescale/timescaledb image is used.
DO $$
BEGIN
  BEGIN
    CREATE EXTENSION IF NOT EXISTS timescaledb;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'TimescaleDB not available – skipping hypertables (%).', SQLERRM;
    RETURN;
  END;

  PERFORM create_hypertable('production.records',         'ts', chunk_time_interval => interval '30 days', if_not_exists => true, migrate_data => true);
  PERFORM create_hypertable('production.downtime_events', 'ts', chunk_time_interval => interval '30 days', if_not_exists => true, migrate_data => true);
  PERFORM create_hypertable('production.alarms',          'ts', chunk_time_interval => interval '30 days', if_not_exists => true, migrate_data => true);
  PERFORM create_hypertable('weld.daily_parameters',      'ts', chunk_time_interval => interval '90 days', if_not_exists => true, migrate_data => true);

  -- Daily machine roll-up for live PLC data at scale (OEE = A x P x Q per machine per day).
  IF NOT EXISTS (SELECT 1 FROM timescaledb_information.continuous_aggregates WHERE view_schema='production' AND view_name='daily_machine_oee') THEN
    EXECUTE $v$
      CREATE MATERIALIZED VIEW production.daily_machine_oee
      WITH (timescaledb.continuous) AS
      SELECT time_bucket(interval '1 day', ts) AS day, machine_idx,
             sum(pt) AS planned_min, sum(opt) AS operating_min, sum(dt) AS downtime_min,
             sum(act) AS units, sum(good) AS good, sum(rej) AS rejected, sum(rw) AS rework,
             sum(ict * act) AS ideal_s
      FROM production.records
      GROUP BY 1, 2
      WITH NO DATA
    $v$;
    PERFORM add_continuous_aggregate_policy('production.daily_machine_oee',
      start_offset => interval '3 days', end_offset => interval '1 hour', schedule_interval => interval '30 minutes');
  END IF;

  -- Keep raw alarm history compact after 90 days.
  BEGIN
    ALTER TABLE production.alarms SET (timescaledb.compress, timescaledb.compress_segmentby = 'machine_idx');
    PERFORM add_compression_policy('production.alarms', interval '90 days', if_not_exists => true);
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Compression policy skipped (%).', SQLERRM;
  END;
END $$;
