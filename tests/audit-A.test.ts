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

