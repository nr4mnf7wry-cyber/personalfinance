-- Compte à deux : espace commun, propriétaire par ligne, historique. Ajouts seulement, aucune donnée modifiée.
ALTER TABLE "User" ADD COLUMN "spaceId" TEXT;
ALTER TABLE "User" ADD COLUMN "isSpace" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Household" ADD COLUMN "mergeRequestedBy" TEXT;
ALTER TABLE "Household" ADD COLUMN "mergeRequestedAt" TIMESTAMP(3);
ALTER TABLE "Household" ADD COLUMN "spaceUserId" TEXT;
ALTER TABLE "Household" ADD COLUMN "mergedAt" TIMESTAMP(3);
ALTER TABLE "Category" ADD COLUMN "ownerId" TEXT;
ALTER TABLE "Transaction" ADD COLUMN "ownerId" TEXT;
ALTER TABLE "PrivateInvestment" ADD COLUMN "ownerId" TEXT;
ALTER TABLE "Debt" ADD COLUMN "ownerId" TEXT;
ALTER TABLE "BankAccount" ADD COLUMN "ownerId" TEXT;
ALTER TABLE "Goal" ADD COLUMN "ownerId" TEXT;
ALTER TABLE "Dividend" ADD COLUMN "ownerId" TEXT;
CREATE TABLE "ChangeLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "model" TEXT NOT NULL,
    "recordId" TEXT,
    "action" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "changes" JSONB NOT NULL,
    CONSTRAINT "ChangeLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ChangeLog_userId_at_idx" ON "ChangeLog"("userId", "at");
CREATE INDEX "ChangeLog_userId_recordId_idx" ON "ChangeLog"("userId", "recordId");
ALTER TABLE "ChangeLog" ADD CONSTRAINT "ChangeLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
