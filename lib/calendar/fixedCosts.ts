// Charges fixes planifiées — occurrences par mois (pur, testé). Fréquences : mensuelle, trimestrielle, annuelle.
//  • Une occurrence tombe le `dayOfMonth` (ramené au dernier jour d'un mois court), à partir du mois de départ.
//  • Trimestrielle : tous les 3 mois depuis le mois de départ ; annuelle : le même mois chaque année.
//  • Fin : aucune occurrence après `endDate` (ex. fin d'un crédit auto).
//  • « Pour ce mois seulement » : overrides["AAAA-MM"] = { amount?, day?, skip?, unscheduled? }.
//  • Sans date ce mois-ci (unscheduled) : toujours due et comptée dans les totaux, mais rangée dans « À planifier ».
//  • Provision (trimestrielle/annuelle) : montant ÷ 3 ou ÷ 12, affiché à titre indicatif chaque mois.
import { detectRecurring, type RecurringItem } from "@/lib/budget/budget";
import type { Entry } from "@/lib/finance/aggregate";

export type Frequency = "monthly" | "quarterly" | "yearly";
export type FixedCost = { id: string; name: string; category: string; amount: number; dayOfMonth: number; frequency: Frequency | string; startYear: number; startMonth: number;
  endDate: string | null; debtId?: string | null; autoPaid: boolean; provision: boolean; overrides?: Record<string, { amount?: number; day?: number; skip?: boolean; unscheduled?: boolean }> | null; confirmed: boolean; archived?: boolean };
export type Occurrence = { fixedCostId: string; name: string; category: string; date: string; amount: number; provisionMonthly: number | null; unscheduled?: boolean };

export const ym = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;
export const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate();
const idx = (y: number, m: number) => y * 12 + (m - 1);
const PERIOD: Record<string, number> = { monthly: 1, quarterly: 3, yearly: 12 };

export function occursIn(fc: FixedCost, y: number, m: number) {
  const d = idx(y, m) - idx(fc.startYear, fc.startMonth);
  if (d < 0) return false;
  return d % (PERIOD[fc.frequency] ?? 1) === 0;
}

export function occurrence(fc: FixedCost, y: number, m: number): Occurrence | null {
  if (fc.archived || !fc.confirmed || !occursIn(fc, y, m)) return null;
  const o = fc.overrides?.[ym(y, m)];
  if (o?.skip) return null;
  const day = Math.min(o?.day ?? fc.dayOfMonth, daysIn(y, m));
  const date = `${ym(y, m)}-${String(day).padStart(2, "0")}`;
  if (fc.endDate && date > fc.endDate) return null;
  const amount = o?.amount ?? fc.amount;
  const per = PERIOD[fc.frequency] ?? 1;
  return { fixedCostId: fc.id, name: fc.name, category: fc.category, date, amount, provisionMonthly: fc.provision && per > 1 ? Math.round((fc.amount / per) * 100) / 100 : null,
    ...(o?.unscheduled ? { unscheduled: true } : {}) };
}

export const occurrencesIn = (fcs: FixedCost[], y: number, m: number) => fcs.map((f) => occurrence(f, y, m)).filter((o): o is Occurrence => o != null);

/** Propositions à confirmer, issues de la détection des récurrences (catégories « fixes » non encore planifiées). */
export function proposals(entries: Entry[], existing: FixedCost[], y: number, m: number): RecurringItem[] {
  const taken = new Set(existing.filter((f) => !f.archived).map((f) => f.category));
  return detectRecurring(entries, y, m).filter((r) => r.group === "fixes" && !taken.has(r.name));
}
