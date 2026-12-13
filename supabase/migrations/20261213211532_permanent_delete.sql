-- alter contributions table to allow permanent member deletion while preserving records
-- Make member_id nullable so we can set it to null when deleting a member
ALTER TABLE public.contributions ALTER COLUMN member_id DROP NOT NULL;

-- Change on delete behavior from restrict to set null
-- This means when a member is deleted, their contributions will have member_id set to null instead of being cascade deleted
-- This preserves the financial records (contributions/expenses) even after members are permanently deleted
