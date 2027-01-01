"use client";
// Impôts › Salaire : l'année d'une personne du brut au net (lib/tax/net), d'après « Votre salaire » et les mois saisis,
// puis l'impôt réellement dû sur chaque partie quand le salaire est le seul revenu de la fiche.
import { useMemo } from "react";
import { isUnknown } from "@/components/tax/taxState";
import type { TaxSheet } from "@/components/tax/useTaxSheet";
import { householdOf, settle, yearPay, type Pay, type PayRow, type PayYear } from "@/lib/tax/net";
import type { PaySetup } from "@/lib/tax/salarySchema";

export const emptyPay = (gross: number | null): PaySetup => ({ gross, benefits: null, thirteenth: null, holiday: null, spouse: null, children: null });
export type Settled = ReturnType<typeof settle>[number];
export type PayView = { person: number; /** prénom, quand la fiche compte deux personnes */ name: string | null; setup: PaySetup | null; year: PayYear | null; missing: string[]; settled: Settled[] | null;
  /** brut annuel saisi dans le profil : c'est lui que la fiche utilise */ manual: boolean; month: Pay | null };

/** Le mois montré d'office : le mois en cours de l'année en cours, sinon décembre. */
const shownMonth = (row: PayRow, year: number) => { const now = new Date(); return row.pays.find((p) => p.month === (now.getFullYear() === year ? now.getMonth() + 1 : 12)) ?? row.pays[row.pays.length - 1]; };

export function usePay(t: TaxSheet, year: number): PayView[] {
  const { counted, params, result } = t; const ledger = t.salary.ledger;
  return useMemo(() => {
    if (!counted || !ledger) return [];
    return counted.persons.flatMap((p, person): PayView[] => {
      const setup = ledger.pay?.[String(person)] ?? null; if (!p.employee && !setup) return []; // pas salarié
      const r = yearPay(ledger.lines, setup, householdOf(counted, person, setup), params, year, person); const y = r?.ok ? r.year : null; const x = result?.persons[person]; const manual = p.employee?.grossTaxable != null;
      // Part de l'impôt : sûre seulement quand le salaire est le seul revenu et la déclaration, celle d'une personne
      const alone = counted.persons.length === 1 && !!x && !!result && !manual && !isUnknown(result) && !result.ipp.municipalMissing && !p.selfEmployed && [x.realEstate, x.replacement, x.other, x.separate].every((v) => v === 0);
      return [{ person, name: counted.persons.length > 1 ? p.label : null, setup, year: y, missing: r && !r.ok ? r.missing : [], settled: y && alone ? settle(y, x.total) : null, manual, month: y ? shownMonth(y.rows[0], year) : null }];
    });
  }, [counted, ledger, params, result, year]);
}
