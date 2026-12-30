// Audit M25 (2e partie) : données fiscales de paie des lots (avantage imposable, année de revenus,
// retenue via la paie) chiffrées dans Transaction.lotTaxEnc — écriture, lecture, migration paresseuse.
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: {} as Record<string, any>, rows: [] as any[], auth: { userId: "u1" } as Record<string, any> }));
vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/server/api", () => ({ requireUser: async () => ({ ...h.auth }) }));
vi.mock("@/lib/fx/historical", async (orig) => ({ ...(await orig<any>()), fetchEcbRateToEur: async () => 1 }));

const KEY = randomBytes(32).toString("base64");
const TAX = ["taxableBenefit", "benefitTaxYear", "payrollTaxWithheld"] as const;

/** Table Transaction factice : where = égalités simples (dont lotTaxEnc: null). */
const matches = (r: any, where: any = {}) => Object.entries(where).every(([k, v]) => (v === null ? r[k] == null : r[k] === v));
function setupDb(rows: any[]) {
  h.rows = rows.map((r) => ({ ...r }));
  let n = 0;
  h.db.transaction = {
    findMany: vi.fn(async (a: any = {}) => h.rows.filter((r) => matches(r, a.where)).map((r) => ({ ...r }))),
    findUnique: vi.fn(async (a: any) => { const r = h.rows.find((x) => x.id === a.where.id); return r ? { ...r } : null; }),
    create: vi.fn(async (a: any) => { const r = { id: `new${++n}`, createdAt: new Date(), lotTaxEnc: null, ...a.data }; h.rows.push(r); return { ...r }; }),
    update: vi.fn(async (a: any) => { const r = h.rows.find((x) => x.id === a.where.id); Object.assign(r, a.data); return { ...r }; }),
    updateMany: vi.fn(async (a: any) => { const rs = h.rows.filter((r) => matches(r, a.where)); rs.forEach((r) => Object.assign(r, a.data)); return { count: rs.length }; }),
  };
  h.db.instrument = { findUnique: vi.fn(async () => ({ id: "i1", userId: "u1" })), upsert: vi.fn(async () => ({ id: "i1" })), update: vi.fn(async () => ({})) };
}
const base = { userId: "u1", date: new Date("2025-03-01T12:00:00Z"), ticker: "ACME", label: "Acme", type: "achat", quantity: 10, unitPrice: 0, currency: "EUR", amount: 0,
  fxRateToEur: 1, sector: null, instrumentId: "i1", fees: 0, tob: 0, otherTaxes: 0, reyndersTax: 0, cgtWithheld: 0, acquisitionType: "rsu_vest", grantDate: null, lockUntil: null,
  fmvAtAcquisition: 50, planName: "Plan RSU", employer: "Acme SA", lotStatus: null, createdAt: new Date("2025-03-01T12:00:00Z") };
const legacy = (id: string, t: any) => ({ ...base, id, lotTaxEnc: null, ...t });
const req = (body: unknown, method = "POST") => new Request("http://localhost/api/investments", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const lotBody = { date: "2025-03-01", ticker: "ACME", quantity: 10, unitPrice: 0, instrumentId: "i1", acquisitionType: "rsu_vest", fmvAtAcquisition: 50,
  taxableBenefit: 512.37, benefitTaxYear: 2025, payrollTaxWithheld: 271.19 };
const routes = async () => ({ list: await import("@/app/api/investments/route"), one: await import("@/app/api/investments/[id]/route") });
const getJson = async () => { const r = await (await routes()).list.GET(); return { status: r.status, body: await r.json() }; };
const taxOf = (t: any) => Object.fromEntries(TAX.map((k) => [k, t[k]]));

beforeEach(() => { process.env.FIELD_ENCRYPTION_KEY = KEY; vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { delete process.env.FIELD_ENCRYPTION_KEY; vi.restoreAllMocks(); });

describe("M25 lots : champs fiscaux de paie chiffrés", () => {
  it("M25 POST : stocké chiffré (aucune valeur en clair en base), réponse au même format", async () => {
    setupDb([]);
    const res = await (await routes()).list.POST(req(lotBody));
    expect(res.status).toBe(201);
    const out = await res.json();
    expect(taxOf(out)).toEqual({ taxableBenefit: 512.37, benefitTaxYear: 2025, payrollTaxWithheld: 271.19 });
    expect(out.lotTaxEnc).toBeUndefined();
    const stored = h.rows[0];
    expect(taxOf(stored)).toEqual({ taxableBenefit: null, benefitTaxYear: null, payrollTaxWithheld: null });
    expect(stored.lotTaxEnc).toMatch(/^v2:k1:/);
    const raw = JSON.stringify(stored);
    for (const v of ["512.37", "271.19", "2025,"]) expect(raw).not.toContain(v);
  });

  it("M25 GET relit des valeurs identiques à celles écrites", async () => {
    setupDb([]);
    await (await routes()).list.POST(req(lotBody));
    const { status, body } = await getJson();
    expect(status).toBe(200);
    expect(taxOf(body[0])).toEqual({ taxableBenefit: 512.37, benefitTaxYear: 2025, payrollTaxWithheld: 271.19 });
    expect(body[0].lotTaxEnc).toBeUndefined();
  });

  it("M25 PATCH partiel : fusion avec les valeurs chiffrées existantes, toujours rien en clair", async () => {
    setupDb([]);
    const { list, one } = await routes();
    const id = (await (await list.POST(req(lotBody))).json()).id;
    const res = await one.PATCH(req({ payrollTaxWithheld: 300 }, "PATCH"), { params: { id } });
    expect(res.status).toBe(200);
    expect(taxOf(await res.json())).toEqual({ taxableBenefit: 512.37, benefitTaxYear: 2025, payrollTaxWithheld: 300 });
    expect(taxOf(h.rows[0])).toEqual({ taxableBenefit: null, benefitTaxYear: null, payrollTaxWithheld: null });
    // modification d'un autre champ : le chiffré reste lisible (contexte indépendant de la ligne modifiée)
    await one.PATCH(req({ quantity: 12, date: "2025-04-01" }, "PATCH"), { params: { id } });
    expect(taxOf((await getJson()).body[0])).toEqual({ taxableBenefit: 512.37, benefitTaxYear: 2025, payrollTaxWithheld: 300 });
    // effacement complet : plus de chiffré
    await one.PATCH(req({ taxableBenefit: null, benefitTaxYear: null, payrollTaxWithheld: null }, "PATCH"), { params: { id } });
    expect(h.rows[0].lotTaxEnc).toBeNull();
    expect(taxOf((await getJson()).body[0])).toEqual({ taxableBenefit: null, benefitTaxYear: null, payrollTaxWithheld: null });
  });

  it("M25 migration paresseuse : lignes en clair chiffrées à la lecture, valeurs GET identiques avant/après", async () => {
    const sample = [legacy("t1", { taxableBenefit: 1100, benefitTaxYear: 2024, payrollTaxWithheld: 500 }), legacy("t2", { taxableBenefit: 900.5, benefitTaxYear: null, payrollTaxWithheld: null }),
      legacy("t3", { taxableBenefit: null, benefitTaxYear: null, payrollTaxWithheld: null, acquisitionType: "purchase", unitPrice: 20, amount: 200 })];
    setupDb(sample);
    const before = (await getJson()).body;
    expect(h.rows.find((r) => r.id === "t1").lotTaxEnc).toMatch(/^v2:k1:/);
    expect(taxOf(h.rows.find((r) => r.id === "t1"))).toEqual({ taxableBenefit: null, benefitTaxYear: null, payrollTaxWithheld: null });
    expect(h.rows.find((r) => r.id === "t2").lotTaxEnc).toMatch(/^v2:k1:/);
    expect(h.rows.find((r) => r.id === "t3").lotTaxEnc).toBeNull(); // rien à chiffrer
    const after = (await getJson()).body;
    expect(after).toEqual(before);
    expect(before.map(taxOf)).toEqual(sample.map(taxOf));
    // une seule écriture de migration par ligne (les lectures suivantes ne réécrivent rien)
    expect(h.db.transaction.updateMany).toHaveBeenCalledTimes(2);
  });

  it("M25 sans clé : écriture de champs fiscaux refusée (503), lignes en clair et lots ordinaires toujours lisibles/enregistrables", async () => {
    delete process.env.FIELD_ENCRYPTION_KEY;
    setupDb([legacy("t1", { taxableBenefit: 1100, benefitTaxYear: 2024, payrollTaxWithheld: 500 })]);
    const { list, one } = await routes();
    const r = await list.POST(req(lotBody));
    expect(r.status).toBe(503);
    expect((await r.json()).error).toContain("FIELD_ENCRYPTION_KEY");
    expect(h.rows).toHaveLength(1);
    const p = await one.PATCH(req({ taxableBenefit: 1200 }, "PATCH"), { params: { id: "t1" } });
    expect(p.status).toBe(503);
    expect(h.rows[0].taxableBenefit).toBe(1100);
    const { status, body } = await getJson();
    expect(status).toBe(200);
    expect(taxOf(body[0])).toEqual({ taxableBenefit: 1100, benefitTaxYear: 2024, payrollTaxWithheld: 500 });
    expect(h.rows[0].lotTaxEnc).toBeNull(); // pas de migration sans clé
    // achat ordinaire (le formulaire envoie les trois champs à null) : accepté sans clé
    const ok = await list.POST(req({ ...lotBody, acquisitionType: "purchase", unitPrice: 20, taxableBenefit: null, benefitTaxYear: null, payrollTaxWithheld: null }));
    expect(ok.status).toBe(201);
  });

  it("M25 chiffré illisible (clé changée) : GET en erreur 500 explicite, jamais de valeurs omises", async () => {
    setupDb([]);
    await (await routes()).list.POST(req(lotBody));
    process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    const { status, body } = await getJson();
    expect(status).toBe(500);
    expect(body.error).toMatch(/illisible/i);
    delete process.env.FIELD_ENCRYPTION_KEY;
    expect((await getJson()).status).toBe(500);
  });

  it("M25 foyer : le chiffré ne fait pas partie des champs partagés", async () => {
    const { SHARED_TX_SELECT, TX_COST_SELECT } = await import("@/lib/server/householdShare");
    expect(Object.keys({ ...SHARED_TX_SELECT, ...TX_COST_SELECT })).not.toContain("lotTaxEnc");
  });
});

describe("compte à deux : données de paie d'un lot", () => {
  const as = (actorId: string) => { h.auth = { userId: "u1", actorId, couple: [{ id: "camille", name: "Camille" }, { id: "sacha", name: "Sacha" }] }; };
  afterEach(() => { h.auth = { userId: "u1" }; });
  it("visibles par leur propriétaire seulement ; l'autre peut corriger le lot sans les lire, les effacer ni se l'attribuer", async () => {
    setupDb([]); as("sacha"); const { list, one } = await routes();
    const id = (await (await list.POST(req({ ...lotBody, ownerId: "sacha" }))).json()).id;
    as("camille"); expect(taxOf((await getJson()).body[0])).toEqual({ taxableBenefit: null, benefitTaxYear: null, payrollTaxWithheld: null });
    const r = await one.PATCH(req({ quantity: 11, taxableBenefit: null, benefitTaxYear: null, payrollTaxWithheld: null }, "PATCH"), { params: { id } });
    expect(r.status).toBe(200); expect((await r.json()).taxableBenefit).toBeNull();
    expect((await one.PATCH(req({ ownerId: "camille" }, "PATCH"), { params: { id } })).status).toBe(403); expect(h.rows[0].ownerId).toBe("sacha");
    as("sacha"); expect((await getJson()).body[0]).toMatchObject({ quantity: 11, taxableBenefit: 512.37, benefitTaxYear: 2025, payrollTaxWithheld: 271.19 });
    await one.PATCH(req({ ownerId: null }, "PATCH"), { params: { id } }); // mis en commun : plus visibles, mais conservées
    expect((await getJson()).body[0].taxableBenefit).toBeNull(); await one.PATCH(req({ ownerId: "sacha", taxableBenefit: null }, "PATCH"), { params: { id } });
    expect((await getJson()).body[0].taxableBenefit).toBe(512.37);
  });
});
