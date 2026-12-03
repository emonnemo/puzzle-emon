-- Puzzle Emon — Add cut_style column to puzzles table
-- Run this SQL in your Supabase project's SQL Editor.

-- Add cut_style column to puzzles table
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'puzzles'
      AND column_name = 'cut_style'
  ) THEN
    ALTER TABLE public.puzzles ADD COLUMN cut_style text NOT NULL DEFAULT 'classic' CHECK (cut_style IN ('classic', 'random'));
  END IF;
END $$;
