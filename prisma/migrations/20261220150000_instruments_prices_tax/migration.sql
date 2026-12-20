-- Phase A : instruments (ISIN), historique de prix, dividendes, coûts de transaction, paramètres fiscaux.
-- Migration ADDITIVE : aucune colonne ni donnée existante n'est modifiée ou supprimée.
-- La reprise des transactions existantes est faite par prisma/data/01_instruments_backfill.sql (rejouable).
--
-- Retour arrière (dans cet ordre) :
--   ALTER TABLE "Transaction" DROP CONSTRAINT "Transaction_instrumentId_fkey";
--   ALTER TABLE "Transaction" DROP COLUMN "instrumentId", DROP COLUMN "fees", DROP COLUMN "tob", DROP COLUMN "otherTaxes";
--   DROP TABLE "Dividend"; DROP TABLE "PriceHistory"; DROP TABLE "Instrument"; DROP TABLE "TaxParameter";

CREATE TABLE "Instrument" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "isin" TEXT,
    "ticker" TEXT,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'unclassified',
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "priceSource" TEXT NOT NULL DEFAULT 'market',
    "priceFrequency" TEXT NOT NULL DEFAULT 'live',
    "ter" DOUBLE PRECISION,
    "assetClass" TEXT,
    "region" TEXT,
    "sector" TEXT,
    "isPensionSavings" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Instrument_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Instrument_userId_ticker_key" ON "Instrument"("userId", "ticker");
CREATE UNIQUE INDEX "Instrument_userId_isin_key" ON "Instrument"("userId", "isin");
CREATE INDEX "Instrument_userId_idx" ON "Instrument"("userId");
ALTER TABLE "Instrument" ADD CONSTRAINT "Instrument_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PriceHistory" (
    "id" TEXT NOT NULL,
    "instrumentId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PriceHistory_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PriceHistory_instrumentId_date_source_key" ON "PriceHistory"("instrumentId", "date", "source");
CREATE INDEX "PriceHistory_instrumentId_date_idx" ON "PriceHistory"("instrumentId", "date");
ALTER TABLE "PriceHistory" ADD CONSTRAINT "PriceHistory_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "Instrument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "Dividend" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "instrumentId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "gross" DOUBLE PRECISION NOT NULL,
    "withholdingTax" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "net" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Dividend_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Dividend_userId_date_idx" ON "Dividend"("userId", "date");
ALTER TABLE "Dividend" ADD CONSTRAINT "Dividend_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Dividend" ADD CONSTRAINT "Dividend_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "Instrument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "TaxParameter" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "incomeYear" INTEGER NOT NULL,
    "region" TEXT NOT NULL DEFAULT '',
    "value" DOUBLE PRECISION,
    "unit" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sourceLabel" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'to_check',
    "note" TEXT,
    CONSTRAINT "TaxParameter_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TaxParameter_key_incomeYear_region_key" ON "TaxParameter"("key", "incomeYear", "region");

ALTER TABLE "Transaction" ADD COLUMN "instrumentId" TEXT;
ALTER TABLE "Transaction" ADD COLUMN "fees" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "Transaction" ADD COLUMN "tob" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "Transaction" ADD COLUMN "otherTaxes" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "Instrument"("id") ON DELETE SET NULL ON UPDATE CASCADE;
