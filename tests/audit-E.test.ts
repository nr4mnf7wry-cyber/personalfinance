// Audit (lot E) : tests de non-régression sécurité — foyer, authentification, admin, chiffrement,
// import Excel, en-têtes, CSV, appels tiers, appartenance des identifiants, journaux.
import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------- Base factice : chaque test branche les méthodes dont il a besoin ----------
const h = vi.hoisted(() => {
  const db: Record<string, any> = {};
  const auth = { userId: "u1", email: "u1@test.be" as string | null };
  return { db, auth };
});
vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/server/api", async () => {
  const { NextResponse } = await import("next/server");
  return { requireUser: async () => (h.auth.userId ? { ...h.auth } : NextResponse.json({ error: "Non authentifié" }, { status: 401 })) };
});

/** Applique un `select` Prisma (y compris imbriqué) à une ligne complète ; sans select, renvoie tout. */
function pick(row: any, select?: any): any {
  if (!select) return row;
  const out: any = {};
  for (const [k, v] of Object.entries(select)) {
    if (!v) continue;
    if (v === true) out[k] = row[k];
    else if (Array.isArray(row[k])) out[k] = row[k].map((x: any) => pick(x, (v as any).select));
    else out[k] = pick(row[k], (v as any).select);
  }
  return out;
}
/** findMany factice : filtre simple sur userId et group (not), applique select / include. */
function table(rows: any[]) {
  return vi.fn(async (args: any = {}) => rows
    .filter((r) => !args.where?.userId || r.userId === args.where.userId)
    .filter((r) => !args.where?.group?.not || r.group !== args.where.group.not)
    .map((r) => pick(r, args.select)));
}
function resetDb() { for (const k of Object.keys(h.db)) delete h.db[k]; h.auth.userId = "u1"; h.auth.email = "u1@test.be"; }
const json = (body: unknown) => new Request("http://localhost/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const keysDeep = (v: any, acc = new Set<string>()): Set<string> => {
  if (Array.isArray(v)) v.forEach((x) => keysDeep(x, acc));
  else if (v && typeof v === "object" && !(v instanceof Date)) for (const [k, x] of Object.entries(v)) { acc.add(k); keysDeep(x, acc); }
  return acc;
};

beforeEach(() => { resetDb(); vi.restoreAllMocks(); });

// =====================================================================================
// H9 — données partagées du foyer : listes blanches de champs, jamais de salaire ni de fiscalité
// =====================================================================================
describe("H9 foyer : données partagées", () => {
  const fullTx = { id: "t1", userId: "u2", date: new Date("2025-01-02"), ticker: "ACME", label: "Acme", type: "achat", quantity: 10, unitPrice: 0, currency: "EUR", amount: 0,
    sector: null, instrumentId: "i1", fees: 1, tob: 2, otherTaxes: 0.5, reyndersTax: 3, cgtWithheld: 4, acquisitionType: "rsu_vest", grantDate: null, lockUntil: null,
    fmvAtAcquisition: 50, planName: "Plan RSU", employer: "Acme SA", lotStatus: null, taxableBenefit: 500, benefitTaxYear: 2025, payrollTaxWithheld: 250, createdAt: new Date() };
  const entries = [
    { id: "e1", userId: "u2", year: 2026, month: 1, group: "revenus", category: "Salaire", subCategory: "", amount: 3200, tags: [], undated: null, projectId: null, transactionId: null },
    { id: "e2", userId: "u2", year: 2026, month: 1, group: "fixes", category: "Loyer", subCategory: "", amount: 900, tags: ["x"], undated: null, projectId: null, transactionId: null },
  ];
  function setup() {
    h.db.user = { findUnique: vi.fn(async () => ({ id: "u1", householdId: "h1" })), findMany: vi.fn(async () => [{ id: "u2", name: "Alex", email: "a@test.be" }]) };
    h.db.sharingSetting = { findMany: vi.fn(async () => ["entries", "investments", "private_investments", "debts", "accounts", "goals"].map((module) => ({ module, visible: true }))) };
    h.db.monthEntry = { findMany: table(entries) };
    h.db.monthBalance = { findMany: table([{ id: "b1", userId: "u2", year: 2026, month: 1, startBalance: 1, endBalance: 5000, accountBalances: { acc1: 5000 }, confirmedAt: null }]) };
    h.db.transaction = { findMany: table([fullTx]) };
    h.db.privateInvestment = { findMany: table([{ id: "p1", userId: "u2", name: "Prêt", amountInvested: 1000, currency: "EUR", startDate: new Date("2024-01-01"), notes: "Prêt à Marc", closedAt: null, closedAmount: null, expectedReturnPct: 3, valuations: [{ id: "v1", date: new Date("2025-01-01"), estimatedValue: 1100, note: "privé" }] }]) };
    h.db.debt = { findMany: table([{ id: "d1", userId: "u2", name: "Auto", type: "car", startDate: new Date("2024-01-01"), amount: 10000, interestRatePct: 3, durationMonths: 48, monthlyPayment: 221, linkedCategoryId: "c1", notes: "note", prepayments: [{ id: "pp", amount: 100, date: new Date(), note: "x" }] }]) };
    h.db.bankAccount = { findMany: table([{ id: "a1", userId: "u2", name: "Courant", categoryIds: ["Loyer"], balance: 5000, allocationPct: 60, monthlyBudget: 900, order: 0 }]) };
    h.db.goal = { findMany: table([{ id: "g1", userId: "u2", name: "Maison", targetAmount: 50000, targetDate: null, type: "project", status: "funding", currentAmount: 1000, sources: [], fundingSource: "compte" }]) };
  }
  const FORBIDDEN = ["taxableBenefit", "payrollTaxWithheld", "benefitTaxYear", "employer", "cgtWithheld", "reyndersTax", "planName", "tob", "otherTaxes", "notes", "allocationPct", "accountBalances", "userId"];

  it("H9 aucun champ fiscal ou de paie et aucune ligne de revenus dans /api/household/shared-data", async () => {
    setup();
    const { GET } = await import("@/app/api/household/shared-data/route");
    const body = await (await GET()).json();
    const data = body.members[0].data;
    const keys = keysDeep(data);
    expect(FORBIDDEN.filter((k) => keys.has(k))).toEqual([]);
    expect(data.entries.map((e: any) => e.group)).not.toContain("revenus");
    expect(JSON.stringify(data)).not.toContain("3200");
  });

  it("H9 le patrimoine du foyer calculé à partir des champs partagés reste identique", async () => {
    setup();
    const { GET } = await import("@/app/api/household/shared-data/route");
    const shared = (await (await GET()).json()).members[0].data;
    const { holdings, investedCapital } = await import("@/lib/finance/metrics");
    const full = JSON.parse(JSON.stringify([fullTx]));
    expect(investedCapital(holdings(shared.transactions), { EUR: 1 } as any).total).toBeCloseTo(investedCapital(holdings(full), { EUR: 1 } as any).total, 9);
  });

  it("H9 listes blanches exportées sans clé interdite", async () => {
    const m = await import("@/lib/server/householdShare");
    const all = [m.SHARED_ENTRY_SELECT, m.SHARED_BALANCE_SELECT, m.SHARED_TX_SELECT, m.SHARED_PRIVATE_SELECT, m.SHARED_DEBT_SELECT, m.SHARED_ACCOUNT_SELECT, m.SHARED_GOAL_SELECT];
    const keys = keysDeep(all);
    expect(FORBIDDEN.filter((k) => k !== "tob" && k !== "otherTaxes" && keys.has(k))).toEqual([]);
  });
});

// =====================================================================================
// M21 — partage remis à « privé » en quittant ou en rejoignant un foyer
// =====================================================================================
describe("M21 foyer : partage réinitialisé", () => {
  it("M21 quitter le foyer remet tous les modules à privé", async () => {
    const reset = vi.fn(async () => ({ count: 6 }));
    h.db.user = { update: vi.fn(async () => ({})) };
    h.db.sharingSetting = { updateMany: reset };
    h.db.$transaction = vi.fn(async (x: any) => (typeof x === "function" ? x(h.db) : Promise.all(x)));
    const { POST } = await import("@/app/api/household/leave/route");
    await POST();
    expect(reset).toHaveBeenCalledWith({ where: { userId: "u1" }, data: { visible: false } });
  });

  it("M21 rejoindre un foyer remet tous les modules à privé", async () => {
    const reset = vi.fn(async () => ({ count: 6 }));
    h.db.user = { findUnique: vi.fn(async () => ({ id: "u1", householdId: null })), update: vi.fn(async () => ({})) };
    h.db.householdInvite = { findUnique: vi.fn(async () => ({ id: "inv", householdId: "h9", code: "X", createdAt: new Date(), usedAt: null })), update: vi.fn(async () => ({})), updateMany: vi.fn(async () => ({ count: 1 })) };
    h.db.sharingSetting = { updateMany: reset };
    h.db.loginAttempt = { create: vi.fn(async () => ({ id: "a" })), count: vi.fn(async () => 1), findMany: vi.fn(async () => []), deleteMany: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) };
    h.db.$transaction = vi.fn(async (x: any) => (typeof x === "function" ? x(h.db) : Promise.all(x)));
    const { POST } = await import("@/app/api/household/join/route");
    const res = await POST(json({ code: "X" }));
    expect(res.status).toBe(200);
    expect(reset).toHaveBeenCalledWith({ where: { userId: "u1" }, data: { visible: false } });
  });
});

// =====================================================================================
// M22 — codes d'invitation : 128 bits, 48 h, usage unique atomique, tentatives limitées
// =====================================================================================
describe("M22 foyer : codes d'invitation", () => {
  function joinDb(invite: any, opts: { updated?: number; attempts?: number } = {}) {
    h.db.user = { findUnique: vi.fn(async () => ({ id: "u1", householdId: null })), update: vi.fn(async () => ({})) };
    h.db.householdInvite = { findUnique: vi.fn(async () => invite), update: vi.fn(async () => ({})), updateMany: vi.fn(async () => ({ count: opts.updated ?? 1 })) };
    h.db.sharingSetting = { updateMany: vi.fn(async () => ({ count: 0 })) };
    h.db.loginAttempt = { create: vi.fn(async () => ({ id: "a" })), count: vi.fn(async () => opts.attempts ?? 1), findMany: vi.fn(async () => []), deleteMany: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) };
    h.db.$transaction = vi.fn(async (x: any) => (typeof x === "function" ? x(h.db) : Promise.all(x)));
  }

  it("M22 le code généré porte au moins 128 bits d'aléa", async () => {
    let created: any = null;
    h.db.user = { findUnique: vi.fn(async () => ({ id: "u1", householdId: "h1" })) };
    h.db.householdInvite = { create: vi.fn(async ({ data }: any) => (created = { id: "i", ...data })) };
    const { POST } = await import("@/app/api/household/invite/route");
    await POST();
    // base32 : 5 bits par caractère ; hex : 4 bits
    const bits = /^[A-Z2-7]+$/.test(created.code) && !/^[0-9A-F]+$/.test(created.code) ? created.code.length * 5 : created.code.length * 4;
    expect(bits).toBeGreaterThanOrEqual(128);
  });

  it("M22 un code de plus de 48 h est refusé", async () => {
    joinDb({ id: "inv", householdId: "h9", code: "X", createdAt: new Date(Date.now() - 49 * 3600_000), usedAt: null });
    const { POST } = await import("@/app/api/household/join/route");
    expect((await POST(json({ code: "X" }))).status).toBe(404);
  });

  it("M22 deux utilisations simultanées : la seconde est refusée (mise à jour conditionnelle)", async () => {
    joinDb({ id: "inv", householdId: "h9", code: "X", createdAt: new Date(), usedAt: null }, { updated: 0 });
    const { POST } = await import("@/app/api/household/join/route");
    const res = await POST(json({ code: "X" }));
    expect(res.status).toBe(404);
    expect(h.db.user.update).not.toHaveBeenCalled();
  });

  it("M22 tentatives de code limitées par utilisateur", async () => {
    joinDb(null, { attempts: 50 });
    const { POST } = await import("@/app/api/household/join/route");
    expect((await POST(json({ code: "NOPE" }))).status).toBe(429);
  });
});

it("M22 a11y : le champ du code d'invitation a un libellé associé", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync("components/settings/HouseholdSettings.tsx", "utf8");
  const id = /<input[^>]*?\sid="([^"]+)"[^>]*?value=\{joinCode\}/.exec(src)?.[1];
  expect(id && (src.includes(`htmlFor="${id}"`) || /aria-label/.test(src))).toBeTruthy();
});
