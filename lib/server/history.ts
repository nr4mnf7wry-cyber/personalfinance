// Historique d'un compte à deux : écrit automatiquement à chaque création, modification ou suppression, au même endroit pour
// toutes les pages (client Prisma, lib/prisma.ts). Rien n'est noté pour un compte seul. Jamais : données fiscales ou de paie.
import { currentRequest, type Change, type LogEntry } from "@/lib/server/context";
import { logRouteError } from "@/lib/server/logError";

type Row = Record<string, any>;
type T = "eur" | "pct" | "date" | "text" | "num" | "bool" | "owner";
type Spec = { label: (r: Row) => string; fields: Record<string, [string, T]>; /** réglage d'ensemble : une ligne sans détail */ quiet?: boolean };
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const when = (r: Row) => (r.month && r.year ? `${MONTHS[r.month - 1]} ${r.year}` : "");
const OWNER: [string, T] = ["À qui", "owner"];

export const TRACKED: Record<string, Spec> = {
  Category: { label: (r) => r.name, fields: { name: ["Nom", "text"], group: ["Groupe", "text"], monthlyBudget: ["Budget", "eur"], softLimit: ["Limite", "eur"], pillar: ["Pilier", "text"], expiresAt: ["Jusqu'au", "date"], archived: ["Archivée", "bool"], ownerId: OWNER } },
  MonthEntry: { label: (r) => `${r.category}, ${when(r)}`, fields: { amount: ["Montant", "eur"], category: ["Catégorie", "text"] } },
  DayEntry: { label: (r) => r.category, fields: { amount: ["Montant", "eur"], date: ["Date", "date"], category: ["Catégorie", "text"], note: ["Note", "text"] } },
  PlannedItem: { label: (r) => r.name, fields: { amount: ["Montant", "eur"], date: ["Date", "date"], name: ["Nom", "text"] } },
  FixedCost: { label: (r) => r.name, fields: { amount: ["Montant", "eur"], dayOfMonth: ["Jour", "num"], frequency: ["Fréquence", "text"], endDate: ["Fin", "date"], name: ["Nom", "text"], archived: ["Archivée", "bool"] } },
  MonthBalance: { label: (r) => `Soldes, ${when(r)}`, fields: { endBalance: ["Fin de mois", "eur"], startBalance: ["Début de mois", "eur"] } },
  MonthFlow: { label: (r) => `Début de mois, ${when(r)}`, fields: { expectedIncome: ["Revenus attendus", "eur"], fixedConfirmed: ["Charges fixes", "eur"], savingsGoal: ["Épargne visée", "eur"] } },
  BankAccount: { label: (r) => r.name, fields: { name: ["Nom", "text"], balance: ["Solde", "eur"], allocationPct: ["Part du salaire", "pct"], monthlyBudget: ["Budget", "eur"], ownerId: OWNER } },
  PrivateInvestment: { label: (r) => r.name, fields: { name: ["Nom", "text"], amountInvested: ["Prix d'achat", "eur"], startDate: ["Date d'achat", "date"], evolutionPct: ["Évolution par an", "pct"], ownershipPct: ["Part détenue", "pct"], closedAt: ["Vendu le", "date"], closedAmount: ["Prix de vente", "eur"], ownerId: OWNER } },
  PrivateInvestmentValuation: { label: () => "Estimation", fields: { estimatedValue: ["Valeur", "eur"], date: ["Date", "date"] } },
  Debt: { label: (r) => r.name, fields: { name: ["Nom", "text"], amount: ["Montant", "eur"], interestRatePct: ["Taux", "pct"], durationMonths: ["Durée (mois)", "num"], monthlyPayment: ["Mensualité", "eur"], startDate: ["Début", "date"], ownerId: OWNER } },
  DebtPrepayment: { label: () => "Remboursement anticipé", fields: { amount: ["Montant", "eur"], date: ["Date", "date"] } },
  Transaction: { label: (r) => r.label ?? r.ticker, fields: { type: ["Opération", "text"], quantity: ["Quantité", "num"], unitPrice: ["Prix unitaire", "num"], date: ["Date", "date"], fees: ["Frais", "num"], ownerId: OWNER } },
  Dividend: { label: () => "Dividende", fields: { gross: ["Brut", "num"], date: ["Date", "date"], ownerId: OWNER } },
  Instrument: { label: (r) => r.name, fields: { name: ["Nom", "text"], type: ["Type", "text"], ter: ["Frais", "pct"] } },
  Goal: { label: (r) => r.name, fields: { name: ["Nom", "text"], targetAmount: ["Cible", "eur"], targetDate: ["Échéance", "date"], monthlyPlanned: ["Versement par mois", "eur"], priority: ["Priorité", "num"], archived: ["Archivé", "bool"], ownerId: OWNER } },
  GoalContribution: { label: (r) => `Versement, ${when(r)}`, fields: { amount: ["Montant", "eur"] } },
  PlanVersion: { label: (r) => r.label, fields: { status: ["Statut", "text"], label: ["Nom", "text"] } },
  PlanDriver: { label: () => "Hypothèses du plan", fields: {}, quiet: true },
  PlanSettings: { label: () => "Réglages du plan", fields: {}, quiet: true },
  LifeEvent: { label: (r) => r.label, fields: { date: ["Date", "date"], label: ["Nom", "text"] } },
};
export const WRITES = new Set(["create", "createMany", "createManyAndReturn", "update", "updateMany", "upsert", "delete", "deleteMany"]);
const plain = (v: unknown) => (v instanceof Date ? v.toISOString() : v ?? null);
const eq = (a: unknown, b: unknown) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 0.005 : plain(a) === plain(b));

export function diff(model: string, before: Row | null, after: Row | null): Change[] {
  const out: Change[] = [];
  for (const [k, [f, t]] of Object.entries(TRACKED[model].fields)) {
    const a = before?.[k], b = after?.[k];
    if (after && !(k in after) && before) continue;
    if (eq(a, b) || (!before && b === false)) continue;
    out.push({ f, from: plain(a), to: plain(b), t });
  }
  return out;
}
const lower = (m: string) => m[0].toLowerCase() + m.slice(1);

/** Exécute une écriture et note ce qui a changé (`raw` = client sans extension, pour lire l'état d'avant). */
export async function tracked(raw: any, model: string, operation: string, args: any, run: () => Promise<any>): Promise<any> {
  const st = currentRequest(), spec = TRACKED[model];
  if (!st?.spaceId || !spec) return run();
  const note = (action: LogEntry["action"], row: Row, changes: Change[]) => {
    if (action === "update" && !changes.length) return;
    if (spec.quiet) { if (!st.log.some((l) => l.model === model)) st.log.push({ model, recordId: null, action: "update", label: spec.label(row), changes: [] }); return; }
    // Personne n'a rien saisi : écriture faite en ouvrant une page (paiement automatique) ou montant fixe reporté
    const auto = action === "create" && (st.req?.method === "GET" || (model === "MonthEntry" && !!st.carried?.has(`${row.group}|${row.category}`)));
    st.log.push({ model, recordId: row.id ?? null, action: auto ? "auto" : action, label: String(spec.label(row) ?? "").slice(0, 200), changes });
  };
  if (spec.quiet) { const r = await run(); note("update", {}, []); return r; }
  if (operation === "create") { const r = await run(); note("create", { ...args.data, ...r }, diff(model, null, { ...args.data, ...r })); return r; }
  if (operation.startsWith("createMany")) { const r = await run(); for (const d of ([] as Row[]).concat(args.data).slice(0, 50)) note("create", d, diff(model, null, d)); return r; }
  // Lignes concernées, telles qu'elles étaient (200 au plus : au-delà, une seule ligne de résumé)
  const before: Row[] = operation === "upsert" || operation === "update" || operation === "delete"
    ? [await raw[lower(model)].findUnique({ where: args.where })].filter(Boolean) : await raw[lower(model)].findMany({ where: args.where, take: 201 });
  const r = await run();
  if (operation === "delete" || operation === "deleteMany") {
    if (before.length > 200) note("delete", { ...before[0], id: null }, [{ f: "Lignes supprimées", from: null, to: r?.count ?? before.length, t: "num" }]);
    else for (const b of before) note("delete", b, diff(model, b, null));
  } else if (operation === "upsert" && !before.length) note("create", { ...args.create, ...r }, diff(model, null, { ...args.create, ...r }));
  else for (const b of before.slice(0, 200)) { const after = { ...b, ...(operation === "updateMany" ? args.data : r) }; note("update", after, diff(model, b, after)); }
  return r;
}

const MERGE_MS = 10 * 60_000;
/** Enregistre l'historique de la requête. Une même personne qui corrige la même ligne dans les 10 minutes : une seule trace. */
export async function flushHistory(raw: any): Promise<void> {
  const st = currentRequest(); if (!st?.spaceId || !st.actorId || !st.log.length) return;
  // Le total du mois est recalculé après une ligne datée : seule la ligne saisie est notée
  const log = st.log.some((l) => l.model === "DayEntry") ? st.log.filter((l) => l.model !== "MonthEntry") : st.log;
  st.log = [];
  try {
    const rows: LogEntry[] = [];
    for (const l of log.slice(0, 200)) {
      const last = l.action === "update" && l.recordId && log.length <= 5
        ? await raw.changeLog.findFirst({ where: { userId: st.spaceId, recordId: l.recordId, at: { gte: new Date(Date.now() - MERGE_MS) } }, orderBy: { at: "desc" } }) : null;
      if (!last || last.actorId !== st.actorId || last.action !== "update") { rows.push(l); continue; }
      const byField = new Map((last.changes as Change[]).map((c) => [c.f, c]));
      for (const c of l.changes) byField.set(c.f, { ...c, from: byField.has(c.f) ? byField.get(c.f)!.from : c.from });
      const changes = Array.from(byField.values()).filter((c) => !eq(c.from, c.to));
      if (changes.length) await raw.changeLog.update({ where: { id: last.id }, data: { changes, label: l.label, at: new Date() } });
      else await raw.changeLog.delete({ where: { id: last.id } });
    }
    if (rows.length) await raw.changeLog.createMany({ data: rows.map((l) => ({ userId: st.spaceId, actorId: st.actorId, model: l.model, recordId: l.recordId, action: l.action, label: l.label, changes: l.changes })) });
  } catch (err) { logRouteError("historique", err); }
}
