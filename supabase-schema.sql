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

-- 4. Claim legacy rows that were written before sign-in existed (user_id IS NULL).
--    After step 5 such rows become invisible to the app, and re-uploading them
--    would fail, so assign them to your account first.
--    Set claim_email to the Google account you sign in with, then run the script.
--    Leaving the placeholder skips this step (safe to run again later).
DO $$
DECLARE
  claim_email TEXT := 'REPLACE_WITH_YOUR_GOOGLE_EMAIL';
  owner_id UUID;
BEGIN
  IF claim_email = 'REPLACE_WITH_YOUR_GOOGLE_EMAIL' THEN
    RAISE NOTICE 'Skipping legacy row claim: claim_email not set.';
    RETURN;
  END IF;

  SELECT id INTO owner_id FROM auth.users WHERE lower(email) = lower(claim_email) LIMIT 1;
  IF owner_id IS NULL THEN
    RAISE EXCEPTION 'No auth user found for %', claim_email;
  END IF;

  UPDATE public.manager_tasks SET user_id = owner_id WHERE user_id IS NULL;
  UPDATE public.manager_vault SET user_id = owner_id WHERE user_id IS NULL;
END $$;

-- New rows default to the signed-in user
ALTER TABLE public.manager_tasks ALTER COLUMN user_id SET DEFAULT auth.uid();
ALTER TABLE public.manager_vault ALTER COLUMN user_id SET DEFAULT auth.uid();

-- 5. Row Level Security: each signed-in user can only see and change their own rows.
--    The anon key ships inside the frontend bundle, so "USING (true)" would let
--    anyone with that key read/delete everything via the REST API without
--    logging in — Google OAuth test-mode only limits who can sign in, not who
--    can call Supabase directly.
ALTER TABLE public.manager_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manager_vault ENABLE ROW LEVEL SECURITY;

-- Remove the old open policies
DROP POLICY IF EXISTS "Allow public read-write for manager_tasks" ON public.manager_tasks;
DROP POLICY IF EXISTS "Allow public read-write for manager_vault" ON public.manager_vault;

DROP POLICY IF EXISTS "Owner read-write for manager_tasks" ON public.manager_tasks;
CREATE POLICY "Owner read-write for manager_tasks"
  ON public.manager_tasks FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Owner read-write for manager_vault" ON public.manager_vault;
CREATE POLICY "Owner read-write for manager_vault"
  ON public.manager_vault FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 6. Enable Full Replica Identity so Real-Time Broadcasts include row data on DELETE
ALTER TABLE public.manager_tasks REPLICA IDENTITY FULL;
ALTER TABLE public.manager_vault REPLICA IDENTITY FULL;

-- 7. Enable Real-Time Broadcasting for instant cross-device updates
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
