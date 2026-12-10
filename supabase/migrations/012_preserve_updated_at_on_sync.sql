-- ============================================================
-- Migration 012: Preserve updated_at during background TMDB sync
-- ============================================================
-- Previously, the BEFORE UPDATE trigger unconditionally overwrote
-- NEW.updated_at = NOW() on every row update — even when background
-- TMDB syncs explicitly passed the existing updated_at to preserve
-- user interaction order on the "In Progress" shelf.

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_TABLE_NAME = 'media_items'
     AND NEW.last_synced_at IS DISTINCT FROM OLD.last_synced_at
     AND NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN
    RETURN NEW;
  END IF;
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
