// Audit (lot A) : défaillances silencieuses — lectures en erreur, écrasements, écritures ignorées.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ---- Simulations : base de données en panne, utilisateur connecté ----
// Toute lecture Prisma échoue avec une erreur qui contient une donnée sensible (montant, e-mail) :
// elle ne doit jamais apparaître dans les journaux.
const SECRET = "jean@example.com 12345,67";
const dbError = Object.assign(new Error(`Timed out fetching a new connection (${SECRET})`), { code: "P2024", meta: { secret: SECRET } });
vi.mock("@/lib/prisma", () => {
  const model = new Proxy({}, { get: () => () => Promise.reject(dbError) });
  return { prisma: new Proxy({}, { get: () => model }) };
});
vi.mock("@/lib/server/api", () => ({ requireUser: async () => ({ userId: "u1", email: null }) }));

const GET_ROUTES: [string, () => Promise<{ GET: (req: Request) => Promise<Response> }>][] = [
  ["/api/entries", () => import("@/app/api/entries/route")],
  ["/api/balances", () => import("@/app/api/balances/route")],
  ["/api/investments", () => import("@/app/api/investments/route")],
  ["/api/private-investments", () => import("@/app/api/private-investments/route")],
  ["/api/debts", () => import("@/app/api/debts/route")],
  ["/api/accounts", () => import("@/app/api/accounts/route")],
  ["/api/categories", () => import("@/app/api/categories/route")],
  ["/api/instruments", () => import("@/app/api/instruments/route")],
  ["/api/dividends", () => import("@/app/api/dividends/route")],
  ["/api/interest", () => import("@/app/api/interest/route")],
  ["/api/tax-parameters", () => import("@/app/api/tax-parameters/route")],
  ["/api/scenarios", () => import("@/app/api/scenarios/route")],
  ["/api/insights/state", () => import("@/app/api/insights/state/route")],
  ["/api/preferences", () => import("@/app/api/preferences/route")],
];

describe("C2 H8 M15 — une lecture en erreur renvoie 500, jamais 200 [] ou {}", () => {
  let log: ReturnType<typeof vi.spyOn>;
  beforeEach(() => { log = vi.spyOn(console, "error").mockImplementation(() => {}); });
  afterEach(() => { log.mockRestore(); });
  for (const [url, mod] of GET_ROUTES) {
    it(`${url} GET → 500 { error } sans donnée sensible dans le journal`, async () => {
      const { GET } = await mod();
      const r = await GET(new Request(`http://localhost${url}?year=2026&month=3`));
      expect(r.status).toBe(500);
      const body = await r.json();
      expect(typeof body.error).toBe("string");
      // jamais l'objet d'erreur brut (meta, arguments de requête) dans le journal
      for (const call of log.mock.calls) for (const a of call) {
        expect(a).not.toBe(dbError);
        expect(typeof a === "object" && a !== null).toBe(false);
        expect(String(a)).not.toContain(SECRET);
      }
    });
  }
});

// ---- Banc d'essai minimal des hooks (sans DOM) : un seul rendu, effets exécutés tout de suite ----
// Les setters enregistrent la valeur dans `cells` ; les fermetures gardent l'état du premier rendu (comme React
// entre deux rendus) : un hook sûr doit donc décider à partir de refs, pas d'un état périmé.
const cells: { v: any }[] = [];
vi.mock("react", async (orig) => {
  const R: any = await orig();
  return {
    ...R,
    useState: (i: any) => { const c = { v: typeof i === "function" ? i() : i }; cells.push(c); return [c.v, (x: any) => { c.v = typeof x === "function" ? x(c.v) : x; }]; },
    useEffect: (f: () => void) => { f(); }, useCallback: (f: any) => f, useMemo: (f: () => any) => f(), useRef: (v: any) => ({ current: v }),
    useContext: (ctx: any) => ctx._currentValue,
  };
});
const api = vi.hoisted(() => ({ getJson: vi.fn(), sendJson: vi.fn() }));
vi.mock("@/lib/api", () => ({ getJson: api.getJson, sendJson: api.sendJson, errorOf: async (_r: unknown, fb = "Erreur") => fb, getDataVersion: () => 0, peekJson: () => undefined }));
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/Toast", () => ({ useToast: () => toast }));
const flush = () => new Promise((r) => setTimeout(r, 0));
const values = () => cells.map((c) => c.v);
const resp = (ok: boolean, status = ok ? 200 : 500) => ({ ok, status, json: async () => (ok ? {} : { error: "Erreur serveur" }) }) as unknown as Response;
beforeEach(() => { cells.length = 0; api.getJson.mockReset(); api.sendJson.mockReset(); toast.mockReset(); });

describe("H8 M15 — instruments, dividendes, paramètres fiscaux : l'erreur remonte au lieu d'une liste vide", () => {
  it("useInvestmentData : paramètres fiscaux en erreur → « indisponibles », distinct de « absent »", async () => {
    api.getJson.mockImplementation(async (url: string) => { if (url === "/api/tax-parameters") throw new Error("Paramètres fiscaux indisponibles (erreur de lecture)"); return []; });
    api.sendJson.mockResolvedValue({ ok: true, json: async () => ({ histories: {}, errors: {}, refreshedAt: null }) });
    const { useInvestmentData } = await import("@/lib/hooks/useInvestmentData");
    useInvestmentData();
    await flush(); await flush();
    const data = values().find((v) => v && typeof v === "object" && "taxParams" in v);
    expect(data?.taxParamsError ?? "").toMatch(/paramètres fiscaux indisponibles/i);
    expect(data?.taxParams).toEqual([]);
  });
});


describe("H1 — profil fiscal / salaire : une lecture en échec ou illisible n'est jamais « rien d'enregistré »", () => {
  it("décision : absent / erreur / illisible, autosave bloqué sauf absent ou lu", async () => {
    const { docLoadOf, docLoadError, canAutosave, docLoadMessage } = await import("@/lib/docLoad");
    const absent = docLoadOf({ profile: null, updatedAt: null, encryption: true }, "profile");
    const invalid = docLoadOf({ profile: null, invalid: true, encryption: true }, "profile");
    const failed = docLoadError(new Error("Erreur 500"));
    const ok = docLoadOf({ profile: { persons: [] }, invalid: false }, "profile");
    expect([absent.status, invalid.status, failed.status, ok.status]).toEqual(["absent", "invalid", "error", "ok"]);
    expect([canAutosave(absent), canAutosave(ok), canAutosave(invalid), canAutosave(failed), canAutosave({ status: "loading" })]).toEqual([true, true, false, false, false]);
    expect(docLoadMessage(invalid, "le profil fiscal")).toMatch(/n'a pas pu être lu.*rien n'a été écrasé/i);
    expect(docLoadMessage(failed, "le profil fiscal")).toMatch(/Erreur 500/);
    expect(docLoadMessage(absent, "le profil fiscal")).toBeNull();
  });

  it("useSalaryLedger : après une lecture en échec, une modification n'envoie aucun PUT", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      api.getJson.mockRejectedValue(new Error("Erreur 500"));
      api.sendJson.mockResolvedValue(resp(true));
      const { useSalaryLedger } = await import("@/lib/hooks/useSalaryLedger");
      const { emptyLedger } = await import("@/lib/tax/salary");
      const h = useSalaryLedger(2026);
      await vi.advanceTimersByTimeAsync(1);
      h.update(emptyLedger());
      await vi.advanceTimersByTimeAsync(1000);
      expect(api.sendJson).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  it("useSalaryLedger : un document illisible (invalid) n'est pas remplacé par un registre vide", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      api.getJson.mockResolvedValue({ ledger: null, invalid: true, encryption: true });
      api.sendJson.mockResolvedValue(resp(true));
      const { useSalaryLedger } = await import("@/lib/hooks/useSalaryLedger");
      const { emptyLedger } = await import("@/lib/tax/salary");
      const h = useSalaryLedger(2026);
      await vi.advanceTimersByTimeAsync(1);
      h.update(emptyLedger());
      await vi.advanceTimersByTimeAsync(1000);
      expect(api.sendJson).not.toHaveBeenCalled();
      expect(values()).toContainEqual(expect.objectContaining({ status: "invalid" }));
    } finally { vi.useRealTimers(); }
  });
});


describe("H2 — ajustement automatique et contrôle du mois : une seule équation", () => {
  // sb 10 000, eb 9 500, revenus 3 000 (base du contrôle : revenus du mois précédent, ici identiques), fixes 1 200,
  // variables 800, investi 500. Avant : ajustement 1 500 (investi ignoré) et écart de contrôle 500.
  const f = { startBalance: 10000, endBalance: 9500, revenue: 3000, revenueBase: 3000, fixes: 1200, variables: 800, invested: 500 };
  it("ajustement = 1 000 et écart de contrôle = 0", async () => {
    const { adjustmentOf, monthCheck } = await import("@/lib/budget/monthInput");
    const adj = adjustmentOf(f);
    expect(adj).toBe(1000);
    expect(monthCheck(f, adj)?.gap).toBe(0);
  });
  it("ajustement null tant qu'un solde manque (jamais calculé avec un solde à 0)", async () => {
    const { adjustmentOf } = await import("@/lib/budget/monthInput");
    expect(adjustmentOf({ ...f, endBalance: null })).toBeNull();
    expect(adjustmentOf({ ...f, startBalance: null })).toBeNull();
  });
  it("ajustement null tant que le montant investi du mois est inconnu", async () => {
    const { adjustmentOf } = await import("@/lib/budget/monthInput");
    expect(adjustmentOf({ ...f, invested: null })).toBeNull();
  });
});

describe("H3 — enregistrement du mois : les deux réponses sont vérifiées", () => {
  it("montants enregistrés mais soldes en échec → erreur, jamais « enregistré »", async () => {
    const { saveOutcome } = await import("@/lib/budget/monthInput");
    const out = await saveOutcome(resp(true), resp(false));
    expect(out.ok).toBe(false);
    expect(out.ok ? "" : out.error).toMatch(/solde/i);
    expect((await saveOutcome(resp(true), resp(true))).ok).toBe(true);
    expect((await saveOutcome(null, resp(true))).ok).toBe(false);
  });
});


describe("L1 — préférences : un enregistrement en échec est annulé et signalé", () => {
  it("usePreferences.update : 500 → valeur restaurée + message d'erreur", async () => {
    api.getJson.mockResolvedValue({ includeUnvested: false });
    api.sendJson.mockResolvedValue(resp(false));
    const { usePreferences } = await import("@/lib/hooks/usePreferences");
    const h = usePreferences();
    await flush();
    await h.update({ includeUnvested: true });
    expect(usePreferences().prefs.includeUnvested).toBe(false);
    expect(toast).toHaveBeenCalledWith(expect.any(String), "error");
  });
  it("usePreferences.update : deux modifications rapides des hypothèses ne s'écrasent pas", async () => {
    api.getJson.mockResolvedValue({});
    api.sendJson.mockResolvedValue(resp(true));
    const { usePreferences } = await import("@/lib/hooks/usePreferences");
    const h = usePreferences();
    await flush();
    // même fermeture (aucun nouveau rendu entre les deux), comme deux champs modifiés coup sur coup
    const { useAssumptionsFrom } = await import("@/lib/hooks/useAssumptions");
    const a = useAssumptionsFrom({ monthTotals: [] } as any);
    await Promise.all([a.save({ inflationPct: 3 }), a.save({ salaryGrowthPct: 1 })]);
    const st = usePreferences().prefs.assumptions ?? {};
    expect(st.inflationPct).toBe(3);
    expect(st.salaryGrowthPct).toBe(1);
    void h;
  });
});

describe("L2 — écritures ignorées", () => {
  it("useAlerts.act : échec de l'enregistrement → état restauré + message", async () => {
    api.getJson.mockResolvedValue([]);
    api.sendJson.mockResolvedValue(resp(false));
    const { useAlerts } = await import("@/lib/hooks/useAlerts");
    const h = useAlerts({ loading: true }, {}, false);
    await flush();
    await h.act({ ruleKey: "r", subjectKey: "s" } as any, "dismiss");
    expect(toast).toHaveBeenCalledWith(expect.any(String), "error");
    expect(cells[0].v).toEqual([]);
  });
  it("import Excel : seule une réponse 409 signifie « catégorie déjà présente »", async () => {
    const { categoryCreateOutcome } = await import("@/lib/budget/monthInput");
    expect(categoryCreateOutcome(resp(true, 201))).toBe("created");
    expect(categoryCreateOutcome(resp(false, 409))).toBe("exists");
    expect(categoryCreateOutcome(resp(false, 500))).toBe("error");
    expect(categoryCreateOutcome(null)).toBe("error");
  });
});
