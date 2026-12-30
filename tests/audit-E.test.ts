// Audit (lot E) : tests de non-régression sécurité — foyer, authentification, admin, chiffrement,
// import Excel, en-têtes, CSV, appels tiers, appartenance des identifiants, journaux.
import { beforeEach, describe, expect, it, vi } from "vitest";

// ---------- Base factice : chaque test branche les méthodes dont il a besoin ----------
const h = vi.hoisted(() => {
  const db: Record<string, any> = {};
  const auth = { userId: "u1", email: "u1@test.be" as string | null };
  const session = { email: "boss@test.be" as string | null };
  return { db, auth, session };
});
vi.mock("next-auth", async (orig) => ({ ...(await orig<any>()), getServerSession: async () => (h.session.email ? { user: { email: h.session.email } } : null) }));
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
    h.db.user = { findUnique: vi.fn(async () => ({ household: null })), update: vi.fn(async () => ({})) };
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
    h.db.household = { findUnique: vi.fn(async () => ({ spaceUserId: null })) };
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
    h.db.household = { findUnique: vi.fn(async () => ({ spaceUserId: null })) };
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

// =====================================================================================
// M23 / L14 — inscription : adresses admin réservées, réponse générique, limite par IP
// =====================================================================================
function attemptsDb(counts: Record<string, number> = {}) {
  const rows: { id: string; email: string }[] = [];
  h.db.loginAttempt = {
    create: vi.fn(async ({ data }: any) => { await Promise.resolve(); const r = { id: `a${rows.length}`, email: data.email }; rows.push(r); return r; }),
    count: vi.fn(async ({ where }: any) => { await Promise.resolve(); return (counts[where.email] ?? 0) + rows.filter((r) => r.email === where.email).length; }),
    findMany: vi.fn(async ({ where }: any) => { await Promise.resolve(); return rows.filter((r) => r.email === where.email).map(() => ({ createdAt: new Date() })); }),
    deleteMany: vi.fn(async () => ({ count: 0 })),
    delete: vi.fn(async () => ({})),
  };
  return rows;
}
const registerReq = (body: unknown, ip = "203.0.113.9") => new Request("http://localhost/api/register", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body) });

describe("M23 L14 inscription", () => {
  beforeEach(() => {
    process.env.ADMIN_EMAILS = "boss@test.be";
    process.env.EODHD_ALLOWED_EMAILS = "fund@test.be";
    attemptsDb();
    h.db.user = { findUnique: vi.fn(async () => null), create: vi.fn(async ({ data }: any) => ({ id: "new", email: data.email })) };
  });

  it("M23 une adresse admin ou EODHD sans compte ne peut pas être enregistrée", async () => {
    const { POST } = await import("@/app/api/register/route");
    for (const email of ["Boss@test.be", "fund@test.be"]) {
      const res = await POST(registerReq({ email, password: "motdepasse1" }));
      expect(res.status).toBe(400);
    }
    expect(h.db.user.create).not.toHaveBeenCalled();
  });

  it("L14 réponse identique pour une adresse déjà utilisée ou réservée", async () => {
    const { POST } = await import("@/app/api/register/route");
    const reserved = await (await POST(registerReq({ email: "boss@test.be", password: "motdepasse1" }))).json();
    h.db.user.findUnique = vi.fn(async () => ({ id: "x" }));
    const res = await POST(registerReq({ email: "taken@test.be", password: "motdepasse1" }));
    const taken = await res.json();
    expect(taken.error).toBe("Inscription impossible avec cette adresse.");
    expect(reserved.error).toBe(taken.error);
  });

  it("L14 inscriptions limitées par adresse IP", async () => {
    attemptsDb({ "register:203.0.113.9": 50 });
    const { POST } = await import("@/app/api/register/route");
    expect((await POST(registerReq({ email: "x@test.be", password: "motdepasse1" }))).status).toBe(429);
  });
});

// =====================================================================================
// L14 — connexion : limite atomique, limite par IP, temps constant, durée de session
// =====================================================================================
describe("L14 connexion", () => {
  const authorize = async (email: string, password: string, ip = "198.51.100.7") => {
    const { authOptions } = await import("@/lib/auth");
    return (authOptions.providers[0] as any).options.authorize({ email, password }, { headers: { "x-forwarded-for": ip } });
  };

  it("L14 limite atomique : 20 tentatives simultanées ne vérifient pas plus de 8 mots de passe", async () => {
    attemptsDb();
    h.db.user = { findUnique: vi.fn(async () => null) };
    await Promise.allSettled(Array.from({ length: 20 }, () => authorize("victim@test.be", "faux")));
    expect(h.db.user.findUnique.mock.calls.length).toBeLessThanOrEqual(8);
  });

  it("L14 limite par adresse IP (pulvérisation sur plusieurs comptes)", async () => {
    attemptsDb({ "loginIp:198.51.100.7": 100 });
    h.db.user = { findUnique: vi.fn(async () => null) };
    await expect(authorize("other@test.be", "faux")).rejects.toThrow("TOO_MANY_ATTEMPTS");
  });

  it("L14 adresse inconnue : bcrypt est quand même exécuté (pas d'écart de temps)", async () => {
    attemptsDb();
    h.db.user = { findUnique: vi.fn(async () => null) };
    const bcrypt = (await import("bcryptjs")).default;
    const spy = vi.spyOn(bcrypt, "compare");
    expect(await authorize("nobody@test.be", "faux")).toBeNull();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("L14 session JWT de 7 jours, renouvelée chaque jour", async () => {
    const { authOptions } = await import("@/lib/auth");
    expect(authOptions.session?.maxAge).toBe(7 * 24 * 3600);
    expect(authOptions.session?.updateAge).toBe(24 * 3600);
  });

  it("journaux : l'erreur Prisma brute n'est pas journalisée à la connexion", async () => {
    const err = Object.assign(new Error("Invalid `prisma.user.findUnique()` invocation:\n\n  where: { email: \"secret@test.be\" }"), { code: "P2000" });
    h.db.loginAttempt = { create: vi.fn(async () => { throw err; }), findMany: vi.fn(async () => { throw err; }), count: vi.fn(async () => { throw err; }) };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(authorize("secret@test.be", "x")).rejects.toThrow("SERVICE_UNAVAILABLE"); // panne ≠ mot de passe incorrect
    const logged = spy.mock.calls.flat().map((x) => (typeof x === "string" ? x : JSON.stringify(x) ?? String(x))).join(" ");
    expect(logged).not.toContain("secret@test.be");
    expect(spy.mock.calls.flat().some((x) => x instanceof Error)).toBe(false);
  });
});

// =====================================================================================
// M24 — statistiques admin : agrégats uniquement, jamais de liste par utilisateur
// =====================================================================================
describe("M24 statistiques admin", () => {
  it("M24 la réponse ne contient ni liste d'utilisateurs, ni e-mail, ni nom", async () => {
    process.env.ADMIN_EMAILS = "boss@test.be";
    const users = [
      { id: "u1", name: "Alice Martin", email: "alice@test.be", createdAt: new Date(), _count: { entries: 3, transactions: 1, debts: 0, bankAccounts: 1, goals: 0, privateInvestments: 0 }, entries: [{ updatedAt: new Date(), year: 2026, month: 11 }] },
      { id: "u2", name: "Bob", email: "bob@test.be", createdAt: new Date(Date.now() - 40 * 86400_000), _count: { entries: 0, transactions: 0, debts: 0, bankAccounts: 0, goals: 0, privateInvestments: 0 }, entries: [] },
    ];
    h.db.user = { count: vi.fn(async () => 2), findMany: vi.fn(async (a: any) => users.map((u) => pick(u, a?.select))) };
    h.db.monthEntry = { count: vi.fn(async () => 3) };
    h.db.transaction = { count: vi.fn(async () => 1) };
    h.db.household = { count: vi.fn(async () => 0) };
    const { GET } = await import("@/app/api/admin/stats/route");
    const body = await (await GET()).json();
    const text = JSON.stringify(body);
    expect(body.users).toBeUndefined();
    expect(text).not.toMatch(/alice|bob|Martin|"u1"|"u2"/);
    expect(body.totalUsers).toBe(2);
    expect(body.activeUsersLast30Days).toBe(1);
    expect(body.usersWithNoData).toBe(1);
    expect(body.signupsByMonth.reduce((s: number, m: any) => s + m.count, 0)).toBe(2);
  });
});

// =====================================================================================
// M25 — intérêts : chiffrés (dataEnc), lecture des anciennes lignes, migration paresseuse
// L16 — chiffrement v2 : AAD (contexte) + identifiant de clé, v1 toujours lisible
// =====================================================================================
describe("M25 L16 chiffrement", () => {
  const KEY = Buffer.alloc(32, 7).toString("base64");
  const plainRow = { id: "r1", userId: "u1", incomeYear: 2025, institution: "Banque X", accountLabel: null, isRegulated: true, holder: "Moi", grossInterest: 812.4, withholdingTax: 0, createdAt: new Date("2026-01-01"), dataEnc: null };

  it("M25 création : aucun montant ni établissement en clair en base", async () => {
    process.env.FIELD_ENCRYPTION_KEY = KEY;
    let stored: any = null;
    h.db.interestIncome = { create: vi.fn(async ({ data }: any) => (stored = { id: "n1", createdAt: new Date(), ...data })) };
    const { POST } = await import("@/app/api/interest/route");
    const res = await POST(json({ incomeYear: 2025, institution: "Banque X", holder: "Moi", isRegulated: false, grossInterest: 812.4, withholdingTax: 243.72 }));
    expect(res.status).toBe(201);
    expect(JSON.stringify(stored)).not.toMatch(/Banque X|812\.4|243\.72/);
    expect((await res.json()).grossInterest).toBe(812.4);
  });

  it("M25 sans clé : écriture refusée, lecture des lignes en clair conservée", async () => {
    delete process.env.FIELD_ENCRYPTION_KEY;
    h.db.interestIncome = { create: vi.fn(), findMany: vi.fn(async () => [plainRow]), updateMany: vi.fn() };
    const { GET, POST } = await import("@/app/api/interest/route");
    expect((await POST(json({ incomeYear: 2025, institution: "B", grossInterest: 1 }))).status).toBe(503);
    expect(h.db.interestIncome.create).not.toHaveBeenCalled();
    const list = await (await GET()).json();
    expect(list[0].grossInterest).toBe(812.4);
  });

  it("M25 avec clé : une ligne en clair est chiffrée puis ses colonnes en clair vidées, la lecture est identique", async () => {
    process.env.FIELD_ENCRYPTION_KEY = KEY;
    let update: any = null;
    h.db.interestIncome = { findMany: vi.fn(async () => [plainRow]), updateMany: vi.fn(async (a: any) => { update = a; return { count: 1 }; }) };
    const { GET } = await import("@/app/api/interest/route");
    const list = await (await GET()).json();
    expect(list[0]).toMatchObject({ id: "r1", incomeYear: 2025, institution: "Banque X", holder: "Moi", grossInterest: 812.4, withholdingTax: 0, isRegulated: true });
    expect(update.where).toMatchObject({ id: "r1", dataEnc: null });
    expect(update.data).toMatchObject({ institution: null, holder: null, grossInterest: null, withholdingTax: null });
    expect(typeof update.data.dataEnc).toBe("string");
  });

  it("L16 v2 : un chiffré déplacé vers un autre contexte (utilisateur) est refusé ; v1 reste lisible", async () => {
    const c = await import("@/lib/server/crypto");
    const v2 = c.encrypt("secret", KEY, "InterestIncome:u1:2025");
    expect(v2!.startsWith("v2:")).toBe(true);
    expect(c.decrypt(v2, KEY, "InterestIncome:u1:2025")).toBe("secret");
    expect(() => c.decrypt(v2, KEY, "InterestIncome:u2:2025")).toThrow();
    const v1 = c.encrypt("ancien", KEY);
    expect(v1!.startsWith("v1:")).toBe(true);
    expect(c.decrypt(v1, KEY)).toBe("ancien");
  });
});

// =====================================================================================
// M26 — import Excel : taille, type, lignes et colonnes limitées ; clés héritées ignorées
// =====================================================================================
describe("M26 import Excel", () => {
  const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  async function upload(bytes: Uint8Array | Buffer, name = "budget.xlsx", type = XLSX_MIME) {
    const fd = new FormData();
    fd.append("file", new File([bytes as unknown as BlobPart], name, { type }));
    const { POST } = await import("@/app/api/import-excel/route");
    return POST(new Request("http://localhost/api/import-excel", { method: "POST", body: fd }));
  }
  async function book(rows: any[][]) {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Budget");
    return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  }

  it("M26 fichier de plus de 2 Mo refusé (413)", async () => {
    expect((await upload(new Uint8Array(2 * 1024 * 1024 + 1))).status).toBe(413);
  });

  it("M26 fichier qui n'est pas un classeur refusé (415)", async () => {
    expect((await upload(Buffer.from("a;b\n1;2"), "budget.csv", "text/csv")).status).toBe(415);
  });

  it("M26 nombre de lignes lues limité à 500", async () => {
    const rows: any[][] = [["", "Janvier"]];
    for (let i = 0; i < 1200; i++) rows.push([`Poste ${i}`, 10]);
    const body = await (await upload(await book(rows))).json();
    expect(body.lineCount).toBeLessThanOrEqual(500);
  });

  it("M26 nombre de colonnes lues limité", async () => {
    const months = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
    const header = [""]; const years: any[] = [""]; const vals: any[] = ["Courses"];
    for (let y = 0; y < 30; y++) for (const m of months) { header.push(m); years.push(header.length % 12 === 2 ? 1990 + y : null); vals.push(1); }
    const body = await (await upload(await book([years, header, vals]))).json();
    expect(body.lineCount).toBeLessThanOrEqual(200);
  });

  it("M26 L une cellule « constructor » n'est pas prise pour une section", async () => {
    const body = await (await upload(await book([["", "Janvier"], ["constructor", 5], ["Loyer", 800]]))).json();
    expect(body.categories.find((c: any) => c.name === "Loyer")?.group).toBe("fixes");
  });
});

// =====================================================================================
// L15 — en-têtes de sécurité, CSV, clé Finnhub hors URL, devises validées
// =====================================================================================
describe("L15 en-têtes et entrées", () => {
  async function headers() {
    const cfg = (await import("../next.config.js")).default as any;
    const list = await cfg.headers();
    return Object.fromEntries(list[0].headers.map((x: any) => [x.key, x.value])) as Record<string, string>;
  }

  it("L15 Content-Security-Policy restrictive et HSTS", async () => {
    const hs = await headers();
    const csp = hs["Content-Security-Policy"] ?? "";
    for (const d of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'", "form-action 'self'", "connect-src 'self'"]) expect(csp).toContain(d);
    expect(csp).not.toMatch(/https?:|\*/);
    expect(hs["Strict-Transport-Security"]).toMatch(/max-age=\d{8,}/);
  });

  it("L15 CSV : préfixes tabulation, retour chariot et espaces neutralisés ; nombres négatifs intacts", async () => {
    const { toCsv } = await import("@/lib/csv");
    const cell = (v: string) => toCsv([[v]]).slice(1).replace(/^"|"$/g, "");
    expect(cell("\t=HYPERLINK(\"x\")").startsWith("'")).toBe(true);
    expect(cell("\r=1+1").startsWith("'")).toBe(true);
    expect(cell("  =1+1").startsWith("'")).toBe(true);
    expect(cell(" -2+3").startsWith("'")).toBe(true);
    expect(cell("-12.5")).toBe("-12.5");
    expect(cell("Loyer")).toBe("Loyer");
  });

  it("L15 Finnhub : clé dans l'en-tête X-Finnhub-Token, pas dans l'URL", async () => {
    process.env.FINNHUB_API_KEY = "fh-secret";
    const calls: { url: string; init: any }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => { calls.push({ url: String(url), init }); return new Response("{}", { status: url.includes("finnhub") ? 200 : 500 }); }));
    const { fetchPrices } = await import("@/lib/server/priceProviders");
    await fetchPrices({ ticker: "ACME", isin: null, currency: "USD", priceSource: "market" }, {});
    vi.unstubAllGlobals();
    const fh = calls.find((c) => c.url.includes("finnhub"))!;
    expect(fh.url).not.toContain("fh-secret");
    expect(new Headers(fh.init?.headers).get("X-Finnhub-Token")).toBe("fh-secret");
  });

  it("L15 taux de change : code devise validé avant l'appel sortant", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ rates: { EUR: 1 } })));
    vi.stubGlobal("fetch", f);
    const { GET } = await import("@/app/api/exchange-rate/route");
    const res = await GET(new Request("http://localhost/api/exchange-rate?from=" + encodeURIComponent("USD&symbols=GBP") + "&to=EUR"));
    vi.unstubAllGlobals();
    expect(res.status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });
});

// =====================================================================================
// L16 — identifiants étrangers vérifiés (compte, ligne de projet, dette) ; tailles bornées
// =====================================================================================
describe("L16 appartenance et tailles", () => {
  const mine = (owner = "u1") => vi.fn(async ({ where }: any) => {
    if (where.goal) return where.goal.userId === owner && where.goalId === "g1" && !String(where.id).startsWith("other") ? { id: where.id } : null;
    return where.userId === owner && !String(where.id).startsWith("other") ? { id: where.id } : null;
  });
  function db() {
    h.db.goal = { findFirst: mine(), findUnique: vi.fn(async () => ({ id: "g1", userId: "u1", status: "funding", lines: [], contributions: [] })), update: vi.fn(async () => ({})), create: vi.fn(async () => ({ id: "g2" })) };
    h.db.goalLine = { findFirst: mine() };
    h.db.bankAccount = { findFirst: mine() };
    h.db.debt = { findFirst: mine() };
    h.db.fixedCost = { findFirst: mine(), findUnique: vi.fn(async () => ({ id: "f1", userId: "u1", startYear: 2025, startMonth: 1 })), update: vi.fn(async () => ({ id: "f1" })) };
    h.db.dayEntry = { create: vi.fn(async ({ data }: any) => ({ id: "d1", ...data })) };
    h.db.monthEntry = { findMany: vi.fn(async () => []), findFirst: vi.fn(async () => null), upsert: vi.fn(async () => ({})), deleteMany: vi.fn(async () => ({})), update: vi.fn(async () => ({})), create: vi.fn(async () => ({})), findUnique: vi.fn(async () => null) };
    h.db.category = { findMany: vi.fn(async () => []) };
    h.db.$transaction = vi.fn(async (x: any) => (typeof x === "function" ? x(h.db) : Promise.all(x)));
  }
  vi.mock("@/lib/server/days", () => ({ recomputeLine: vi.fn(async () => {}) }));
  const day = (extra: object) => json({ date: "2026-12-01", group: "variables", category: "Courses", amount: 10, ...extra });

  it("L16 saisie datée : compte d'un autre utilisateur refusé", async () => {
    db();
    const { POST } = await import("@/app/api/days/route");
    expect((await POST(day({ accountId: "other-acc" }))).status).toBe(404);
    expect(h.db.dayEntry.create).not.toHaveBeenCalled();
  });

  it("L16 saisie datée : ligne de sous-budget d'un autre projet refusée", async () => {
    db();
    const { POST } = await import("@/app/api/days/route");
    expect((await POST(day({ projectId: "g1", projectLineId: "other-line" }))).status).toBe(404);
    h.db.goalLine.findFirst = vi.fn(async () => null);
    expect((await POST(day({ projectId: "g1", projectLineId: "line-of-g9" }))).status).toBe(404);
  });

  it("L16 charge fixe : dette d'un autre utilisateur refusée", async () => {
    db();
    const { PATCH } = await import("@/app/api/fixed-costs/[id]/route");
    const res = await PATCH(json({ debtId: "other-debt" }), { params: { id: "f1" } });
    expect(res.status).toBe(404);
    expect(h.db.fixedCost.update).not.toHaveBeenCalled();
  });

  it("L16 objectif : dette d'un autre utilisateur refusée (création et modification)", async () => {
    db();
    const { POST } = await import("@/app/api/goals/route");
    expect((await POST(json({ name: "Rembourser", type: "debt", debtId: "other-debt" }))).status).toBe(404);
    const { PATCH } = await import("@/app/api/goals/[id]/route");
    expect((await PATCH(json({ debtId: "other-debt" }), { params: { id: "g1" } })).status).toBe(404);
    expect(h.db.goal.update).not.toHaveBeenCalled();
  });

  it("L16 saisie mensuelle : plus de 500 lignes ou de 20 tags refusés", async () => {
    db();
    const { POST } = await import("@/app/api/entries/route");
    const line = { group: "variables", category: "Courses", amount: 1 };
    expect((await POST(json({ year: 2026, month: 1, lines: Array.from({ length: 501 }, () => line) }))).status).toBe(400);
    expect((await POST(json({ year: 2026, month: 1, lines: [{ ...line, tags: Array.from({ length: 21 }, (_, i) => `t${i}`) }] }))).status).toBe(400);
    expect((await POST(json({ year: 2026, month: 1, lines: [{ ...line, category: "x".repeat(201) }] }))).status).toBe(400);
  });

  it("actifs et prêts : le lien n'accepte que ses propres données ; part et montants bornés", async () => {
    h.db.debt = { create: vi.fn(async () => ({ id: "d" })), findFirst: vi.fn(async ({ where }: any) => (where.id === "mine" && where.userId === "u1" ? { id: "mine" } : null)) };
    h.db.category = { create: vi.fn(async () => ({ id: "c" })) };
    h.db.privateInvestment = { create: vi.fn(async () => ({ id: "a" })), findFirst: vi.fn(async ({ where }: any) => (where.id === "house" && where.userId === "u1" ? { id: "house" } : null)) };
    const loan = { name: "Auto", type: "car", startDate: "2026-01-01", amount: 1000, interestRatePct: 2, durationMonths: 12, monthlyPayment: 90 };
    const debts = await import("@/app/api/debts/route"); const assets = await import("@/app/api/private-investments/route");
    expect((await debts.POST(json({ ...loan, assetId: "autre" }))).status).toBe(404); expect(h.db.debt.create).not.toHaveBeenCalled();
    expect((await debts.POST(json({ ...loan, assetId: "house" }))).status).toBe(201);
    const house = { name: "Maison", kind: "real_estate", amountInvested: 300000, startDate: "2026-01-01" };
    expect((await assets.POST(json({ ...house, debtId: "autre" }))).status).toBe(404); expect(h.db.privateInvestment.create).not.toHaveBeenCalled();
    for (const bad of [{ ownershipPct: 0 }, { ownershipPct: 101 }, { amountInvested: -1 }, { kind: "château" }]) expect((await assets.POST(json({ ...house, ...bad }))).status).toBe(400);
    expect((await assets.POST(json({ ...house, evolutionPct: 2, estimate: { date: "2026-12-30", value: 330000 }, debtId: "mine" }))).status).toBe(201);
    expect(h.db.privateInvestment.create.mock.calls[0][0].data).toMatchObject({ ownershipPct: 100, evolutionPct: 2, valuations: { create: [{ estimatedValue: 330000 }] }, loans: { connect: [{ id: "mine" }] } });
  });

  it("L16 textes libres bornés (nom 200, notes 2000)", async () => {
    h.db.debt = { create: vi.fn(async () => ({ id: "d" })) };
    h.db.category = { create: vi.fn(async () => ({ id: "c" })), findFirst: vi.fn(async () => null), findMany: vi.fn(async () => []) };
    const { POST } = await import("@/app/api/debts/route");
    const base = { name: "Auto", type: "car", startDate: "2026-01-01", amount: 1000, interestRatePct: 2, durationMonths: 12, monthlyPayment: 90 };
    expect((await POST(json({ ...base, notes: "n".repeat(2001) }))).status).toBe(400);
    expect((await POST(json({ ...base, name: "n".repeat(201) }))).status).toBe(400);
  });
});

// =====================================================================================
// À vérifier (journaux) — les écritures ne journalisent plus l'objet d'erreur Prisma brut
// =====================================================================================
describe("journaux des routes d'écriture", () => {
  it("journaux : POST /api/accounts en erreur ne journalise ni l'objet brut ni les arguments", async () => {
    const err = Object.assign(new Error("Invalid `prisma.bankAccount.create()` invocation:\n\n  data: { name: \"Compte secret\", balance: 98765 }"), { code: "P2000" });
    h.db.bankAccount = { create: vi.fn(async () => { throw err; }), findMany: vi.fn(async () => []), count: vi.fn(async () => 0), aggregate: vi.fn(async () => ({ _max: { order: 0 } })) };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { POST } = await import("@/app/api/accounts/route");
    const res = await POST(json({ name: "Compte secret", balance: 98765 }));
    expect(res.status).toBe(500);
    const logged = spy.mock.calls.flat();
    expect(logged.some((x) => x instanceof Error)).toBe(false);
    expect(logged.map(String).join(" ")).not.toMatch(/98765|Compte secret/);
  });
});
