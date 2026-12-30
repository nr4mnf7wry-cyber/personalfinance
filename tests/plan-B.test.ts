// Plan pluriannuel (lot B) : routes /api/fplan/**, hypothèses par défaut sourcées, partage foyer « plan ».
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultDrivers, HEALTH_INDEX_FORECAST, INFLATION_FORECAST } from "@/lib/fplan/defaults";
import { defaultPlanSettings, pensionDefault, planSettingsSchema, resolveSettings } from "@/lib/fplan/settingsSchema";
import { sharedPlanSalary } from "@/lib/server/householdShare";
import { SHARING_MODULES } from "@/lib/sharing";

const h = vi.hoisted(() => ({ db: {} as Record<string, any>, auth: { userId: "u1" as string | null } }));
vi.mock("@/lib/prisma", () => ({ prisma: h.db }));
vi.mock("@/lib/server/api", async () => {
  const { NextResponse } = await import("next/server");
  return { requireUser: async () => (h.auth.userId ? { userId: h.auth.userId, email: null } : NextResponse.json({ error: "Non authentifié" }, { status: 401 })) };
});

const req = (url: string, method = "GET", body?: unknown) =>
  new Request(`http://localhost${url}`, body === undefined ? { method } : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const ctx = (id: string) => ({ params: { id } });
const keysDeep = (v: any, acc = new Set<string>()): Set<string> => {
  if (Array.isArray(v)) v.forEach((x) => keysDeep(x, acc));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { acc.add(k); keysDeep(x, acc); }
  return acc;
};
beforeEach(() => { for (const k of Object.keys(h.db)) delete h.db[k]; h.auth.userId = "u1"; h.db.$transaction = async (a: any) => (typeof a === "function" ? a(h.db) : Promise.all(a)); });
afterEach(() => { vi.restoreAllMocks(); });

const pensionParam = { key: "pension.ceiling_30", incomeYear: 2026, region: "", value: 1050, unit: "eur", label: "Épargne-pension : plafond régime 30 %", sourceLabel: "Wikifin (FSMA)", sourceUrl: "https://www.wikifin.be/x", checkedAt: "2026-12-20", status: "checked" };

describe("Réglages de planification (schéma, défauts, versionnement)", () => {
  it("défauts internes : horizon 3, octobre, run-rate 6 mois, arrondi 10 €, saisonnalité, ordre réserve → pension → objectifs → placements", () => {
    const d = defaultPlanSettings();
    expect(planSettingsSchema.safeParse(d).success).toBe(true);
    expect([d.horizon, d.planningMonth, d.runRateMonths, d.roundTo, d.seasonality]).toEqual([3, 10, 6, 10, true]);
    expect(d.defaultMethod).toEqual({ revenus: "seasonal", salary: "schedule", fixes: "schedule", variables: "seasonal", projets: "schedule" });
    expect(d.allocation).toEqual({ reserveMonths: null, order: ["reserve", "pension", "goals", "investments"], pensionAmount: null, prepayment: null });
    expect(planSettingsSchema.safeParse({ ...d, horizon: 11 }).success).toBe(false);
    expect(planSettingsSchema.safeParse({ ...d, allocation: { ...d.allocation, order: ["reserve", "reserve"] } }).success).toBe(false);
  });
  it("versionné par année : année enregistrée, sinon héritée d'une année ANTÉRIEURE (signalée), jamais postérieure", () => {
    const s27 = { ...defaultPlanSettings(), horizon: 7 };
    const stored = { byYear: { "2027": s27, "2030": { ...defaultPlanSettings(), horizon: 3 } } };
    expect(resolveSettings(stored, 2027)).toMatchObject({ origin: "saved", settings: { horizon: 7 } });
    expect(resolveSettings(stored, 2028)).toMatchObject({ origin: "inherited", inheritedFrom: 2027, settings: { horizon: 7 } });
    expect(resolveSettings(stored, 2026)).toMatchObject({ origin: "default", inheritedFrom: null, settings: { horizon: 3 } });
  });
  it("épargne-pension lue dans Fiscalité pour l'année ; absente pour 2027 → raison, jamais l'année précédente", () => {
    expect(pensionDefault([pensionParam as any], 2026, "30")).toMatchObject({ ok: true, value: 1050, sourceUrl: "https://www.wikifin.be/x" });
    const r = pensionDefault([pensionParam as any], 2027, "30");
    expect(r.ok).toBe(false);
    expect((r as any).value).toBeUndefined();
  });
});

describe("Hypothèses externes par défaut : sourcées, datées, null si non trouvées", () => {
  it("chaque valeur porte source, adresse https, date de publication et date de contrôle", () => {
    for (const v of [...INFLATION_FORECAST, ...HEALTH_INDEX_FORECAST]) {
      expect(v.value).not.toBeNull();
      expect(v.sourceUrl).toMatch(/^https:\/\/www\.plan\.be\//);
      expect(v.sourceDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(v.checkedDate).toBe("2026-12-29");
    }
  });
  it("indexation salariale : null (« à compléter ») avec indication ; années non publiées : null, jamais 0", () => {
    const d = defaultDrivers(2027, 10);
    expect(d.filter((x) => x.type === "indexation").every((x) => x.value === null && !!x.hint)).toBe(true);
    const inf = d.filter((x) => x.type === "inflation");
    expect(inf.find((x) => x.year === 2027)?.value).toBe(2.9);
    expect(inf.find((x) => x.year === 2027)?.source?.url).toMatch(/^https:/);
    expect(inf.find((x) => x.year === 2032)).toMatchObject({ value: null, source: null });
  });
});

describe("/api/fplan/settings", () => {
  function setup(stored: any = null) {
    h.db.planSettings = { findUnique: vi.fn(async () => (stored ? { userId: "u1", data: stored, updatedAt: new Date("2026-12-01") } : null)), upsert: vi.fn(async (a: any) => ({ ...a.create, updatedAt: new Date() })) };
    h.db.user = { findUnique: vi.fn(async () => ({ preferences: { pensionRegime: { "2026": "30" } } })) };
    h.db.taxParameter = { findMany: vi.fn(async (a: any) => [{ ...pensionParam, checkedAt: new Date("2026-12-20") }].filter((p) => p.incomeYear === a.where.incomeYear && p.key === a.where.key)) };
  }
  it("GET sans réglage → défauts signalés + plafond pension de l'année", async () => {
    setup();
    const { GET } = await import("@/app/api/fplan/settings/route");
    const b = await (await GET(req("/api/fplan/settings?planYear=2026"))).json();
    expect(b).toMatchObject({ planYear: 2026, origin: "default", settings: { horizon: 3 }, pension: { ok: true, value: 1050 } });
    const b27 = await (await GET(req("/api/fplan/settings?planYear=2027"))).json();
    expect(b27.pension.ok).toBe(false);
  });
  it("PUT valide (bornes) et ne remplace que l'année visée", async () => {
    setup({ byYear: { "2027": { ...defaultPlanSettings(), horizon: 4 } } });
    const { PUT } = await import("@/app/api/fplan/settings/route");
    expect((await PUT(req("/x", "PUT", { planYear: 2028, settings: { ...defaultPlanSettings(), horizon: 12 } }))).status).toBe(400);
    const r = await PUT(req("/x", "PUT", { planYear: 2028, settings: { ...defaultPlanSettings(), horizon: 8 } }));
    expect(r.status).toBe(200);
    const data = h.db.planSettings.upsert.mock.calls[0][0].update.data;
    expect(data.byYear["2027"].horizon).toBe(4);
    expect(data.byYear["2028"].horizon).toBe(8);
  });
  it("GET en erreur de lecture → 500 (jamais les défauts silencieusement)", async () => {
    setup(); h.db.planSettings.findUnique = vi.fn(async () => { throw Object.assign(new Error("boom 1234 €"), { code: "P2024" }); });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { GET } = await import("@/app/api/fplan/settings/route");
    const r = await GET(req("/api/fplan/settings"));
    expect(r.status).toBe(500);
    expect(log.mock.calls.flat().join(" ")).not.toContain("1234");
  });
});

describe("/api/fplan/drivers", () => {
  it("GET sans hypothèse enregistrée → défauts sourcés (origin default) ; PUT remplace l'année ; URL non https refusée", async () => {
    const rows: any[] = [];
    h.db.planSettings = { findUnique: vi.fn(async () => null) };
    h.db.planDriver = {
      findMany: vi.fn(async (a: any) => rows.filter((r) => r.userId === a.where.userId && r.planYear === a.where.planYear)),
      deleteMany: vi.fn(async (a: any) => { for (let i = rows.length - 1; i >= 0; i--) if (rows[i].userId === a.where.userId && rows[i].planYear === a.where.planYear) rows.splice(i, 1); return {}; }),
      createMany: vi.fn(async (a: any) => { a.data.forEach((d: any, i: number) => rows.push({ id: `d${i}`, ...d })); return { count: a.data.length }; }),
    };
    const { GET, PUT } = await import("@/app/api/fplan/drivers/route");
    const b = await (await GET(req("/api/fplan/drivers?planYear=2027"))).json();
    expect(b.saved).toBe(false);
    expect(b.drivers.length).toBe(6); // 2 hypothèses sourcées × 3 ans (horizon fixe)
    expect(b.drivers.every((d: any) => d.origin === "default")).toBe(true);
    expect(b.references.healthIndex.length).toBeGreaterThan(0);
    const bad = await PUT(req("/x", "PUT", { planYear: 2027, drivers: [{ type: "inflation", year: 2027, value: 2, source: { label: "x", url: "http://exemple.be", date: "2026-12-01" } }] }));
    expect(bad.status).toBe(400);
    const ok = await (await PUT(req("/x", "PUT", { planYear: 2027, drivers: [{ type: "indexation", year: 2027, value: 2.1, month: 1, target: "salary:0" }] }))).json();
    expect(ok.drivers).toEqual([{ id: "d0", type: "indexation", year: 2027, value: 2.1, month: 1, target: "salary:0", source: null, origin: "user" }]);
  });
});

describe("/api/fplan/events : appartenance", () => {
  it("PATCH / DELETE d'un événement d'un autre utilisateur → 404, rien n'est modifié", async () => {
    const ev = { id: "e1", userId: "u2", date: "2028-05", label: "Naissance", effects: [] };
    h.db.lifeEvent = {
      findFirst: vi.fn(async (a: any) => (a.where.id === ev.id && a.where.userId === ev.userId ? ev : null)),
      update: vi.fn(), deleteMany: vi.fn(async (a: any) => ({ count: a.where.userId === ev.userId ? 1 : 0 })),
    };
    const { PATCH, DELETE } = await import("@/app/api/fplan/events/[id]/route");
    expect((await PATCH(req("/x", "PATCH", { label: "Autre" }), ctx("e1"))).status).toBe(404);
    expect((await DELETE(req("/x", "DELETE"), ctx("e1"))).status).toBe(404);
    expect(h.db.lifeEvent.update).not.toHaveBeenCalled();
  });
  it("POST valide la date AAAA-MM et borne les effets", async () => {
    h.db.lifeEvent = { count: vi.fn(async () => 0), create: vi.fn(async (a: any) => ({ id: "n1", ...a.data })) };
    const { POST } = await import("@/app/api/fplan/events/route");
    expect((await POST(req("/x", "POST", { date: "2028-13", label: "x", effects: [] }))).status).toBe(400);
    const r = await POST(req("/x", "POST", { date: "2029-03", label: "Achat maison", effects: [{ line: "fix:fc:loyer", kind: "stop" }] }));
    expect(await r.json()).toEqual({ id: "n1", date: "2029-03", label: "Achat maison", effects: [{ line: "fix:fc:loyer", kind: "stop" }] });
  });
});

const line = (over: any = {}) => ({ key: "rev:salary:0", group: "revenus", label: "Salaire", method: "schedule", phasing: { kind: "schedule" }, source: { kind: "salary" },
  cells: [{ year: 2027, refValue: 42000, userValue: null, overridden: false }], ...over });
const version = (over: any = {}) => ({ label: "Plan 2027 – v1", type: "plan", baseYear: 2027, horizon: 5, asOf: { year: 2026, month: 11 }, settingsSnapshot: { horizon: 5 }, checks: [], lines: [line()], ...over });

describe("/api/fplan/versions", () => {
  function setup() {
    h.db.planVersion = { create: vi.fn(async (a: any) => ({ createdAt: new Date("2026-12-29"), ...a.data, id: "v1" })), updateMany: vi.fn(async () => ({ count: 1 })), findFirst: vi.fn(async () => null), findMany: vi.fn(async () => []) };
    h.db.planLine = { createMany: vi.fn(async (a: any) => ({ count: a.data.length })) };
    h.db.planCell = { createMany: vi.fn(async (a: any) => ({ count: a.data.length })) };
  }
  it("refuse (409) une version avec un contrôle « error » sans accord ; accepte avec acknowledge", async () => {
    setup();
    const { POST } = await import("@/app/api/fplan/versions/route");
    const checks = [{ level: "error", code: "negative_capacity", message: "Capacité d'épargne négative", year: 2027 }, { level: "warning", code: "w", message: "w" }];
    const r = await POST(req("/x", "POST", version({ checks })));
    expect(r.status).toBe(409);
    expect((await r.json()).errors.map((e: any) => e.code)).toEqual(["negative_capacity"]);
    expect(h.db.planVersion.create).not.toHaveBeenCalled();
    expect((await POST(req("/x", "POST", version({ checks, acknowledge: true })))).status).toBe(200);
    expect((await POST(req("/x", "POST", version({ checks: [checks[1]] })))).status).toBe(200);
  });
  it("activate : l'ancienne version active (même année, même type) est archivée ; lignes et cellules enregistrées", async () => {
    setup();
    const { POST } = await import("@/app/api/fplan/versions/route");
    const b = await (await POST(req("/x", "POST", version({ activate: true })))).json();
    expect(b).toMatchObject({ id: "v1", status: "active", baseYear: 2027, asOf: { year: 2026, month: 11 } });
    expect(h.db.planVersion.updateMany.mock.calls[0][0]).toEqual({ where: { userId: "u1", baseYear: 2027, type: "plan", status: "active" }, data: { status: "archived" } });
    const data = h.db.planVersion.create.mock.calls[0][0].data;
    expect(data.userId).toBe("u1");
    // 3 écritures groupées (version, lignes, cellules) — jamais une requête par ligne
    const lines = h.db.planLine.createMany.mock.calls[0][0].data; const cells = h.db.planCell.createMany.mock.calls[0][0].data;
    expect(lines[0]).toMatchObject({ versionId: data.id, key: "rev:salary:0", sourceKind: "salary", parentKey: null });
    expect(lines[0].cells).toBeUndefined();
    expect(cells[0]).toMatchObject({ lineId: lines[0].id, year: 2027, refValue: 42000, userValue: null });
  });
  it("lignes en double, trop d'années ou année hors horizon → 400", async () => {
    setup();
    const { POST } = await import("@/app/api/fplan/versions/route");
    expect((await POST(req("/x", "POST", version({ lines: [line(), line()] })))).status).toBe(400);
    const cells = Array.from({ length: 12 }, (_, i) => ({ year: 2027 + i, refValue: 1, userValue: null, overridden: false }));
    expect((await POST(req("/x", "POST", version({ lines: [line({ cells })] })))).status).toBe(400);
    expect((await POST(req("/x", "POST", version({ lines: [line({ cells: [{ year: 2035, refValue: 1, userValue: null, overridden: false }] })] })))).status).toBe(400);
    expect((await POST(req("/x", "POST", version({ lines: [line({ cells: [{ year: 2026, refValue: 1, userValue: null, overridden: false }] })] })))).status).toBe(200);
  });
  it("[id] : version d'un autre utilisateur → 404 ; DELETE archive, n'efface jamais", async () => {
    setup(); h.db.planVersion.updateMany = vi.fn(async (a: any) => ({ count: a.where.userId === "u1" && a.where.id === "mine" ? 1 : 0 })); h.db.planVersion.delete = vi.fn();
    const { GET, PATCH, DELETE } = await import("@/app/api/fplan/versions/[id]/route");
    expect((await GET(req("/x"), ctx("other"))).status).toBe(404);
    expect((await PATCH(req("/x", "PATCH", { status: "active" }), ctx("other"))).status).toBe(404);
    expect((await DELETE(req("/x", "DELETE"), ctx("other"))).status).toBe(404);
    expect((await (await DELETE(req("/x", "DELETE"), ctx("mine"))).json())).toEqual({ ok: true, status: "archived" });
    expect(h.db.planVersion.delete).not.toHaveBeenCalled();
    expect(h.db.planVersion.findFirst.mock.calls.every((c: any) => c[0].where.userId === "u1")).toBe(true);
  });
  it("GET liste en erreur de lecture → 500", async () => {
    setup(); h.db.planVersion.findMany = vi.fn(async () => { throw new Error("x"); });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { GET } = await import("@/app/api/fplan/versions/route");
    expect((await GET(req("/api/fplan/versions"))).status).toBe(500);
  });
});

describe("Foyer : module « plan » (privé par défaut, salaire net planifié seulement)", () => {
  it("« plan » est un module de partage, désactivé par défaut", async () => {
    expect(SHARING_MODULES).toContain("plan");
    h.db.sharingSetting = { findMany: vi.fn(async () => []) };
    const { GET } = await import("@/app/api/household/sharing/route");
    expect((await (await GET()).json()).find((r: any) => r.module === "plan")).toEqual({ module: "plan", visible: false });
  });
  it("quitter / rejoindre un foyer remet TOUS les modules (dont « plan ») en privé : updateMany sans filtre de module", async () => {
    h.db.user = { findUnique: vi.fn(async () => ({ household: null })), update: vi.fn(() => "u") }; h.db.sharingSetting = { updateMany: vi.fn(() => "s") }; h.db.$transaction = vi.fn(async () => []);
    const { POST } = await import("@/app/api/household/leave/route");
    await POST();
    expect(h.db.sharingSetting.updateMany).toHaveBeenCalledWith({ where: { userId: "u1" }, data: { visible: false } });
  });

  // Version active complète du partenaire : salaire net + brut en sous-ligne, autres lignes, notes, hypothèses, contrôles.
  const fullVersion = {
    id: "pv1", userId: "u2", label: "Plan secret", type: "plan", status: "active", baseYear: 2027, horizon: 5, asOfYear: 2026, asOfMonth: 11, createdAt: new Date(),
    settingsSnapshot: { pensionAmount: 1050 }, checks: [{ level: "warning", code: "c", message: "Précompte 777" }],
    lines: [
      { id: "l1", key: "rev:salary:0", group: "revenus", label: "Salaire net Alex", parentKey: null, pillar: null, person: "0", method: "schedule", sourceKind: "salary", sourceId: "s1", phasing: {}, order: 0,
        cells: [{ id: "c1", year: 2027, refValue: 41000, userValue: 42000, overridden: true, note: "promotion 9999", baseRefAtOverride: 41000, months: Array(12).fill(3500) },
                { id: "c2", year: 2028, refValue: 43000, userValue: null, overridden: false, note: null, baseRefAtOverride: null, months: null }] },
      { id: "l2", key: "rev:salary:0:gross", group: "revenus", label: "Brut", parentKey: "rev:salary:0", pillar: null, person: "0", method: "schedule", sourceKind: "salary", sourceId: null, phasing: {}, order: 1,
        cells: [{ id: "c3", year: 2027, refValue: 65432, userValue: null, overridden: false, note: null, baseRefAtOverride: null, months: null }] },
      { id: "l3", key: "rev:salary:1", group: "revenus", label: "Salaire du conjoint", parentKey: null, pillar: null, person: "1", method: "schedule", sourceKind: "salary", sourceId: null, phasing: {}, order: 2,
        cells: [{ id: "c4", year: 2027, refValue: 30303, userValue: null, overridden: false, note: null, baseRefAtOverride: null, months: null }] },
      { id: "l4", key: "fix:tax:ipp", group: "fixes", label: "Impôt", parentKey: null, pillar: null, person: null, method: "schedule", sourceKind: "tax", sourceId: null, phasing: {}, order: 3,
        cells: [{ id: "c5", year: 2027, refValue: 5555, userValue: null, overridden: false, note: null, baseRefAtOverride: null, months: null }] },
      { id: "l5", key: "rev:other:div", group: "revenus", label: "Dividendes", parentKey: null, pillar: null, person: null, method: "schedule", sourceKind: "investment_income", sourceId: null, phasing: {}, order: 4,
        cells: [{ id: "c6", year: 2027, refValue: 888, userValue: null, overridden: false, note: null, baseRefAtOverride: null, months: null }] },
    ],
  };
  /** findFirst factice qui applique where (y compris celui des lignes imbriquées) et select comme Prisma. */
  function applySelect(row: any, select: any): any {
    const out: any = {};
    for (const [k, v] of Object.entries<any>(select)) {
      if (v === true) out[k] = row[k];
      else if (Array.isArray(row[k])) out[k] = row[k].filter((x: any) => Object.entries(v.where ?? {}).every(([wk, wv]) => x[wk] === wv)).map((x: any) => applySelect(x, v.select));
    }
    return out;
  }
  it("/api/household/shared-data : seul le salaire net planifié du membre sort (ni brut, ni autres lignes, notes, hypothèses, contrôles)", async () => {
    h.db.user = { findUnique: vi.fn(async () => ({ id: "u1", householdId: "h1" })), findMany: vi.fn(async () => [{ id: "u2", name: "Alex", email: "a@test.be" }]) };
    h.db.sharingSetting = { findMany: vi.fn(async () => [{ module: "plan", visible: true }]) };
    h.db.planVersion = { findFirst: vi.fn(async (a: any) => (a.where.userId === "u2" && a.where.status === "active" && a.where.type === "plan" ? applySelect(fullVersion, a.select) : null)) };
    const { GET } = await import("@/app/api/household/shared-data/route");
    const body = await (await GET()).json();
    const data = body.members[0].data;
    expect(Object.keys(data)).toEqual(["plan"]);
    expect(data.plan).toEqual({ baseYear: 2027, salary: [{ year: 2027, annual: 42000, months: Array(12).fill(3500) }, { year: 2028, annual: 43000, months: null }] });
    expect([...keysDeep(data)].sort()).toEqual(["annual", "baseYear", "months", "plan", "salary", "year"]);
    const s = JSON.stringify(body);
    for (const leak of ["65432", "30303", "5555", "888", "9999", "777", "1050", "secret", "pv1", "s1"]) expect(s).not.toContain(leak);
  });
  it("module « plan » non partagé → aucune requête sur les versions du membre", async () => {
    h.db.user = { findUnique: vi.fn(async () => ({ id: "u1", householdId: "h1" })), findMany: vi.fn(async () => [{ id: "u2", name: "Alex", email: "a@test.be" }]) };
    h.db.sharingSetting = { findMany: vi.fn(async () => [{ module: "goals", visible: true }]) };
    h.db.goal = { findMany: vi.fn(async () => []) };
    h.db.planVersion = { findFirst: vi.fn() };
    const { GET } = await import("@/app/api/household/shared-data/route");
    const body = await (await GET()).json();
    expect(body.members[0].data.plan).toBeUndefined();
    expect(h.db.planVersion.findFirst).not.toHaveBeenCalled();
  });
  it("salaire manquant une année → null, jamais 0 ; pas de version active → null", () => {
    expect(sharedPlanSalary(null)).toBeNull();
    const r = sharedPlanSalary({ baseYear: 2027, lines: [{ person: "0", cells: [{ year: 2027, refValue: null, userValue: null, overridden: false, months: null }] }] });
    expect(r?.salary[0].annual).toBeNull();
  });
});

describe("Hooks client : fusion des réglages, édition des hypothèses, version active", async () => {
  const { mergeSettings, setDriver } = await import("@/lib/hooks/usePlanSettings");
  const { activeVersion } = await import("@/lib/hooks/usePlanData");
  it("mergeSettings fusionne allocation et méthodes clé par clé", () => {
    const m = mergeSettings(defaultPlanSettings(), { allocation: { reserveMonths: 6 }, defaultMethod: { variables: "run_rate" } });
    expect(m.allocation).toMatchObject({ reserveMonths: 6, order: ["reserve", "pension", "goals", "investments"] });
    expect(m.defaultMethod).toMatchObject({ variables: "run_rate", salary: "schedule" });
  });
  it("setDriver : valeur modifiée → source externe retirée ; mois seul → source gardée ; optionnelle vidée → retirée", () => {
    const src = { label: "BFP", url: "https://www.plan.be/x", date: "2026-06-12" };
    const list = [{ type: "inflation" as const, year: 2027, value: 2.9, month: null, target: null, source: src }];
    expect(setDriver(list, { type: "inflation", year: 2027, target: null }, { value: 3.1 })[0]).toMatchObject({ value: 3.1, source: null });
    expect(setDriver(list, { type: "inflation", year: 2027, target: null }, { month: 1 })[0].source).toEqual(src);
    const withRaise = setDriver(list, { type: "raise", year: 2027, target: null }, { value: 2 }, true);
    expect(withRaise).toHaveLength(2);
    expect(setDriver(withRaise, { type: "raise", year: 2027, target: null }, { value: null }, true)).toHaveLength(1);
  });
  it("activeVersion : la version active de l'année et du type demandés", () => {
    const v = (id: string, over: any) => ({ id, label: id, type: "plan", status: "active", baseYear: 2027, horizon: 5, asOf: { year: 2026, month: 11 }, createdAt: "2026-12-01", checks: [], ...over });
    const list = [v("a", { status: "archived" }), v("b", {}), v("c", { type: "reforecast" }), v("d", { baseYear: 2028 })];
    expect(activeVersion(list as any, 2027)?.id).toBe("b");
    expect(activeVersion(list as any, 2027, "reforecast")?.id).toBe("c");
    expect(activeVersion(list as any, 2029)).toBeNull();
  });
  it("le code client du plan n'embarque pas zod (imports de settingsSchema en type seulement)", async () => {
    const fs = await import("node:fs");
    for (const f of ["components/settings/PlanSettings.tsx", "components/settings/PlanAllocation.tsx", "components/settings/PlanDrivers.tsx", "lib/hooks/usePlanSettings.ts", "lib/hooks/usePlanData.ts"]) {
      const src = fs.readFileSync(f, "utf8");
      expect(src).not.toMatch(/from "zod"/);
      expect(src).not.toMatch(/^import \{(?![^}]*\btype\b)[^}]*\} from "@\/lib\/fplan\/settingsSchema"/m);
    }
  });
});
