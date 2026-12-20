-- Journal des tentatives de connexion échouées (limitation anti force brute).
-- Ne contient ni mot de passe ni donnée financière ; purgé automatiquement après 24 h.
-- Retour arrière : DROP TABLE "LoginAttempt";
CREATE TABLE "LoginAttempt" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LoginAttempt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "LoginAttempt_email_createdAt_idx" ON "LoginAttempt"("email", "createdAt");
