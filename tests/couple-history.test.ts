// Compte à deux : historique (qui a changé quoi) et groupes du patrimoine par propriétaire.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Member } from "@/lib/couple/names";
import { headlineWealth, type WealthData } from "@/lib/finance/wealth";
import { cashByOwner, linesByOwner } from "@/lib/finance/wealthOwners";
import { currentRequest, runRequest } from "@/lib/server/context";
import { diff, flushHistory, tracked, TRACKED } from "@/lib/server/history";

/** Petite base en mémoire : une table suivie et le journal. */
function fake() {
  const rows = new Map<string, any>([["d1", { id: "d1", name: "Prêt maison", amount: 200000, interestRatePct: 2, ownerId: null }], ["d2", { id: "d2", name: "Prêt auto", amount: 9000, interestRatePct: 3, ownerId: "sacha" }]]);
  const logs: any[] = []; let n = 0;
  const debt = {
    findUnique: async ({ where }: any) => (rows.has(where.id) ? { ...rows.get(where.id) } : null), findMany: async () => Array.from(rows.values(), (r) => ({ ...r })),
    update: async ({ where, data }: any) => { rows.set(where.id, { ...rows.get(where.id), ...data }); return rows.get(where.id); },
    create: async ({ data }: any) => { const r = { id: `n${++n}`, ...data }; rows.set(r.id, r); return r; }, delete: async ({ where }: any) => { const r = rows.get(where.id); rows.delete(where.id); return r; },
  };
  const changeLog = {
    findFirst: async ({ where }: any) => logs.filter((l) => l.recordId === where.recordId && l.at >= where.at.gte).at(-1) ?? null,
    update: async ({ where, data }: any) => Object.assign(logs.find((l) => l.id === where.id), data), delete: async ({ where }: any) => logs.splice(logs.findIndex((l) => l.id === where.id), 1),
    createMany: async ({ data }: any) => { for (const d of data) logs.push({ id: `l${++n}`, at: new Date(), ...d }); },
  };
  const raw: any = { debt, monthEntry: { create: async ({ data }: any) => ({ id: `m${++n}`, ...data }), findUnique: async () => null }, changeLog };
  const as = (actor: string, run: () => Promise<unknown>, method = "PATCH", space: string | null = "espace") => runRequest({ method, headers: {} }, async () => { const st = currentRequest()!; st.actorId = actor; st.spaceId = space; await run(); await flushHistory(raw); });
  const update = (id: string, data: any) => { const args = { where: { id }, data }; return tracked(raw, "Debt", "update", args, () => debt.update(args)); };
  return { raw, logs, as, update };
}

describe("historique", () => {
  it("note la personne, la ligne et l'avant / après", async () => {
    const f = fake(); await f.as("camille", () => f.update("d1", { interestRatePct: 2.5 }));
    expect(f.logs).toHaveLength(1);
    expect(f.logs[0]).toMatchObject({ userId: "espace", actorId: "camille", action: "update", label: "Prêt maison", changes: [{ f: "Taux", from: 2, to: 2.5, t: "pct" }] });
  });
  it("sans changement : rien ; compte seul : rien", async () => {
    const f = fake(); await f.as("camille", () => f.update("d1", { interestRatePct: 2 })); await f.as("camille", () => f.update("d1", { interestRatePct: 4 }), "PATCH", null);
    expect(f.logs).toHaveLength(0);
  });
  it("même personne, même ligne, dans les 10 minutes : une seule trace, valeur de départ gardée ; l'autre personne : une autre trace", async () => {
    const f = fake(); await f.as("camille", () => f.update("d1", { amount: 199000 })); await f.as("camille", () => f.update("d1", { amount: 198000 }));
    expect(f.logs.map((l) => l.changes)).toEqual([[{ f: "Montant", from: 200000, to: 198000, t: "eur" }]]);
    await f.as("sacha", () => f.update("d1", { amount: 197000 })); expect(f.logs.map((l) => l.actorId)).toEqual(["camille", "sacha"]);
    await f.as("sacha", () => f.update("d1", { amount: 198000 })); expect(f.logs).toHaveLength(1); // revenue à sa valeur : plus rien à montrer
  });
  it("changement de propriétaire et suppression", async () => {
    const f = fake(); await f.as("sacha", () => f.update("d2", { ownerId: null }));
    expect(f.logs[0].changes).toEqual([{ f: "À qui", from: "sacha", to: null, t: "owner" }]);
    const args = { where: { id: "d2" } }; await f.as("sacha", () => tracked(f.raw, "Debt", "delete", args, () => f.raw.debt.delete(args)));
    expect(f.logs[1]).toMatchObject({ action: "delete", label: "Prêt auto" });
  });
  it("montant fixe reporté ou écriture en ouvrant une page : « automatique », jamais au nom de quelqu'un qui n'a rien saisi", async () => {
    const f = fake(); const line = (category: string) => { const args = { data: { group: "fixes", category, year: 2026, month: 12, amount: 14 } }; return tracked(f.raw, "MonthEntry", "create", args, () => f.raw.monthEntry.create(args)); };
    await f.as("camille", async () => { currentRequest()!.carried = new Set(["fixes|Netflix"]); await line("Netflix"); await line("Loyer"); }, "POST");
    await f.as("camille", () => line("Internet"), "GET");
    expect(f.logs.map((l) => [l.label.split(",")[0], l.action])).toEqual([["Netflix", "auto"], ["Loyer", "create"], ["Internet", "auto"]]);
  });
  it("aucune donnée fiscale ou de paie n'est suivie", () => {
    expect(Object.keys(TRACKED).filter((m) => /Tax|Salary|Payslip|Household|User|Interest/i.test(m))).toEqual([]);
    expect(diff("Transaction", null, { type: "achat", quantity: 1, tob: 3.5, reyndersTax: 10 }).map((c) => c.f)).toEqual(["Opération", "Quantité"]);
  });
});

describe("routes : contexte de requête et vue", () => {
  const files: string[] = []; const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f === "route.ts") files.push(p); } }; walk("app/api");
  it("chaque route passe par safeRoute ou safeGet (sinon : ni vue séparée, ni historique)", () => {
    const bare = files.filter((p) => !p.includes("nextauth")).flatMap((p) => { const s = readFileSync(p, "utf8");
      return [...(s.match(/export async function (GET|POST|PUT|PATCH|DELETE)/g) ?? []), ...(s.match(/export const (GET|POST|PUT|PATCH|DELETE) = (?!safe(Route|Get)\()/g) ?? [])].map((m) => `${p} ${m}`); });
    expect(bare).toEqual([]);
  });
  it("pas de total calculé par la base sur des lignes qui ont un propriétaire (la vue séparée ne s'y appliquerait pas)", () => {
    const sums = files.filter((p) => !/api\/(admin|household|couple|auth)/.test(p)).filter((p) => /\.(aggregate|groupBy)\(|\$queryRaw/.test(readFileSync(p, "utf8")));
    expect(sums).toEqual([]);
  });
});

describe("patrimoine par propriétaire", () => {
  const M: Member[] = [{ id: "camille", name: "Camille" }, { id: "sacha", name: "Sacha" }]; const at = new Date(2026, 10, 30);
  const accounts = [{ id: "c1", ownerId: "camille" }, { id: "c2", ownerId: "sacha" }, { id: "c3", ownerId: null }];
  const balance = { year: 2026, month: 11, endBalance: 6000, startBalance: null, accountBalances: { c1: 1000, c2: 2000, c3: 2500, "legacy:sacha": 500 } };
  const d = { balances: [balance], instruments: [], histories: {}, rates: { EUR: 1 }, transactions: [],
    privateInvestments: [{ id: "a1", name: "Maison", kind: "real_estate", amountInvested: 300000, startDate: "2020-01-01", currency: "EUR", ownershipPct: 100, valuations: [], ownerId: null }, { id: "a2", name: "Voiture", kind: "vehicle", amountInvested: 10000, startDate: "2022-01-01", currency: "EUR", ownershipPct: 100, valuations: [], ownerId: "sacha" }],
    debts: [{ id: "l1", name: "Prêt", amount: 200000, startDate: "2020-01-01", interestRatePct: 2, durationMonths: 240, monthlyPayment: 1011.77, assetId: "a1", ownerId: null, prepayments: [] }] } as unknown as WealthData;
  it("la somme des groupes = le patrimoine net à deux", () => {
    const g = linesByOwner(d, at, 6000, balance, accounts, M, new Set());
    expect(g.map((x) => x.name)).toEqual(["À nous deux", "Camille", "Sacha"]);
    expect(g.reduce((s, x) => s + x.net, 0)).toBeCloseTo(headlineWealth(d, at).netWorthMarket, 2);
    expect(g[1].net).toBe(1000); expect(g[2].lines.map((l) => l.label)).toEqual(["Voiture", "Comptes"]);
  });
  it("détail des comptes incomplet : pas de répartition devinée", () => {
    expect(cashByOwner({ endBalance: 7000, accountBalances: balance.accountBalances }, accounts)).toBeNull();
    const g = linesByOwner(d, at, 7000, { ...balance, endBalance: 7000 }, accounts, M, new Set());
    expect(g.map((x) => x.lines.find((l) => l.key === "cash")?.value ?? null)).toEqual([7000, null]); // seulement « À nous deux » ; Camille n'a rien d'autre
  });
});
