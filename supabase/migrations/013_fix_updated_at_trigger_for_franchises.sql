-- ============================================================
-- Migration 013: Fix update_updated_at_column() trigger for franchises
-- ============================================================
-- In PL/pgSQL, combining `TG_TABLE_NAME = 'media_items' AND NEW.last_synced_at ...`
-- in a single IF expression causes PostgreSQL to resolve `NEW.last_synced_at`
-- even when the trigger fires on `public.franchises` (which has no `last_synced_at`
-- column), failing every UPDATE on `public.franchises` with error 42703.
-- Nesting the IF statements ensures `NEW.last_synced_at` is only evaluated for
-- `media_items`.

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_TABLE_NAME = 'media_items' THEN
    IF NEW.last_synced_at IS DISTINCT FROM OLD.last_synced_at
       AND NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN
      RETURN NEW;
    END IF;
  END IF;
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
