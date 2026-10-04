-- ==============================================================================
-- Manager App - Supabase Database Schema & Migration Script
-- ==============================================================================
-- Instructions:
-- 1. Open your Supabase Dashboard (https://supabase.com/dashboard)
-- 2. Select your shared project (same as Calendar app or new project)
-- 3. Click "SQL Editor" in the left sidebar
-- 4. Paste this entire script and click "Run" (green button)
-- (Safe to run multiple times without losing any existing data!)
-- ==============================================================================

-- 1. Create Tasks Table (if not exists)
CREATE TABLE IF NOT EXISTS public.manager_tasks (
  id TEXT PRIMARY KEY,
  user_id UUID,
  title TEXT NOT NULL,
  status TEXT DEFAULT 'todo',
  relevance_score DOUBLE PRECISION DEFAULT 0,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Ensure non-destructive schema additions
ALTER TABLE public.manager_tasks ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE public.manager_tasks ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'todo';
ALTER TABLE public.manager_tasks ADD COLUMN IF NOT EXISTS relevance_score DOUBLE PRECISION DEFAULT 0;
ALTER TABLE public.manager_tasks ADD COLUMN IF NOT EXISTS data JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.manager_tasks ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

-- 2. Create Vault Assets Table (if not exists)
CREATE TABLE IF NOT EXISTS public.manager_vault (
  id TEXT PRIMARY KEY,
  user_id UUID,
  name TEXT NOT NULL,
  type TEXT,
  category TEXT,
  size TEXT,
  drive_file_id TEXT,
  source_task TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Ensure non-destructive schema additions
ALTER TABLE public.manager_vault ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE public.manager_vault ADD COLUMN IF NOT EXISTS drive_file_id TEXT;
ALTER TABLE public.manager_vault ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.manager_vault ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

-- 3. Performance Indexes
CREATE INDEX IF NOT EXISTS idx_manager_tasks_user_id ON public.manager_tasks(user_id);
CREATE INDEX IF NOT EXISTS idx_manager_tasks_updated_at ON public.manager_tasks(updated_at);
CREATE INDEX IF NOT EXISTS idx_manager_vault_user_id ON public.manager_vault(user_id);
CREATE INDEX IF NOT EXISTS idx_manager_vault_drive_id ON public.manager_vault(drive_file_id);

-- 4. Enable Row Level Security (RLS)
ALTER TABLE public.manager_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manager_vault ENABLE ROW LEVEL SECURITY;

-- Allow read-write operations for authenticated and anonymous clients (matches Calendar pattern)
DROP POLICY IF EXISTS "Allow public read-write for manager_tasks" ON public.manager_tasks;
CREATE POLICY "Allow public read-write for manager_tasks" 
  ON public.manager_tasks FOR ALL 
  USING (true) 
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public read-write for manager_vault" ON public.manager_vault;
CREATE POLICY "Allow public read-write for manager_vault" 
  ON public.manager_vault FOR ALL 
  USING (true) 
  WITH CHECK (true);

-- 5. Enable Full Replica Identity so Real-Time Broadcasts include row data on DELETE
ALTER TABLE public.manager_tasks REPLICA IDENTITY FULL;
ALTER TABLE public.manager_vault REPLICA IDENTITY FULL;

-- 6. Enable Real-Time Broadcasting for instant cross-device updates
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'manager_tasks'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.manager_tasks;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'manager_vault'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.manager_vault;
  END IF;
END $$;
