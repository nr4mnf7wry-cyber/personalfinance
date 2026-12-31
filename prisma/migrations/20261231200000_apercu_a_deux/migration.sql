-- Fusion prévue plus tard : aperçu à deux, une copie jetable (jamais les comptes d'origine), refaite quand l'un des deux change.
ALTER TABLE "Household" ADD COLUMN IF NOT EXISTS "previewUserId" TEXT;
ALTER TABLE "Household" ADD COLUMN IF NOT EXISTS "previewHash" TEXT;
