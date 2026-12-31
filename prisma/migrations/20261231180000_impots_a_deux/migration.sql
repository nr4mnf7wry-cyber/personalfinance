-- Impôts à deux : accord de chacun (rien n'est partagé par défaut). Charges de même intitulé : complétées une fois.
ALTER TABLE "Household" ADD COLUMN IF NOT EXISTS "taxSharing" JSONB;
ALTER TABLE "Household" ADD COLUMN IF NOT EXISTS "chargesAt" TIMESTAMP(3);
