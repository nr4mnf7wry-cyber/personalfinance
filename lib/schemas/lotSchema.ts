import { z } from "zod";
import { dayKey, localToday } from "@/lib/dates";
import { ACQUISITION_TYPES, EMPLOYER_ACQ, type AcquisitionType } from "@/lib/finance/lots";

// Champs de lot (actions de l'employeur) acceptés par l'API des transactions.
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}/).nullable().optional();
export const lotFields = {
  acquisitionType: z.enum(ACQUISITION_TYPES as [AcquisitionType, ...AcquisitionType[]]).optional(),
  grantDate: isoDay,
  lockUntil: isoDay,
  fmvAtAcquisition: z.number().min(0).nullable().optional(),
  planName: z.string().max(120).nullable().optional(),
  employer: z.string().max(120).nullable().optional(),
  lotStatus: z.enum(["forfeited"]).nullable().optional(),
  taxableBenefit: z.number().min(0).nullable().optional(), // EUR (fiche de paie), quelle que soit la devise du titre
  benefitTaxYear: z.number().int().min(2000).max(2100).nullable().optional(),
  payrollTaxWithheld: z.number().min(0).nullable().optional(), // EUR
};

/** Valeur à l'acquisition obligatoire pour un lot de l'employeur déjà acquis (sinon l'apport serait inconnu). */
export function lotProblem(d: { type?: string; acquisitionType?: string; fmvAtAcquisition?: number | null; date?: string }): string | null {
  if (d.type === "vente" || !d.acquisitionType || !EMPLOYER_ACQ.has(d.acquisitionType as AcquisitionType)) return null;
  const acquired = d.date ? dayKey(d.date) <= localToday() : true; // par jour (achat du jour stocké à midi)
  if (acquired && (d.fmvAtAcquisition == null)) return "Indiquez la valeur de marché unitaire à la date d'acquisition (elle détermine l'apport de votre employeur).";
  return null;
}

/** Champs fiscaux de paie : jamais écrits en clair (chiffrés par lib/server/lotTaxStore.ts). */
const LOT_TAX_FIELDS = new Set(["taxableBenefit", "benefitTaxYear", "payrollTaxWithheld"]);

/** Données Prisma pour les champs de lot présents dans la requête (hors champs fiscaux de paie). */
export function lotData(d: Record<string, any>) {
  const out: Record<string, any> = {};
  for (const k of Object.keys(lotFields)) {
    if (d[k] === undefined || LOT_TAX_FIELDS.has(k)) continue;
    out[k] = (k === "grantDate" || k === "lockUntil") ? (d[k] ? new Date(d[k]) : null) : d[k];
  }
  return out;
}
