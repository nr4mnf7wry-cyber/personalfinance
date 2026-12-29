import { afterEach, describe, expect, it, vi } from "vitest";
import { withReadRetry } from "@/lib/server/readRetry";

describe("lectures : erreurs passagères de connexion retentées", () => {
  it("P2024 (délai du pool) puis succès : la lecture aboutit", async () => {
    let n = 0;
    const r = await withReadRetry("findMany", async () => { if (n++ === 0) throw Object.assign(new Error("pool"), { code: "P2024" }); return [1]; });
    expect(r).toEqual([1]); expect(n).toBe(2);
  });
  it("une écriture sur erreur ambiguë (P1008) n'est pas rejouée", async () => {
    let n = 0;
    await expect(withReadRetry("create", async () => { n++; throw Object.assign(new Error("timeout"), { code: "P1008" }); })).rejects.toThrow();
    expect(n).toBe(1);
  });
  it("une erreur non passagère (P2022 colonne absente) échoue tout de suite", async () => {
    let n = 0;
    await expect(withReadRetry("findMany", async () => { n++; throw Object.assign(new Error("col"), { code: "P2022" }); })).rejects.toThrow();
    expect(n).toBe(1);
  });
  it("trois échecs passagers : l'erreur remonte (jamais une liste vide)", async () => {
    let n = 0;
    await expect(withReadRetry("findMany", async () => { n++; throw Object.assign(new Error("down"), { code: "P1001" }); })).rejects.toThrow();
    expect(n).toBe(3);
  });
});

describe("client : GET en 5xx retenté une fois, détail technique conservé", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  it("500 puis 200 : les données arrivent", async () => {
    const f = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ error: "x", code: "P2024" }), { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ id: 1 }]), { status: 200 }));
    vi.stubGlobal("fetch", f);
    const { getJson } = await import("@/lib/api");
    expect(await getJson("/api/debts")).toEqual([{ id: 1 }]);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("500 deux fois : erreur avec route, statut et code", async () => {
    const f = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ error: "Lecture impossible.", code: "P2024" }), { status: 500 }));
    vi.stubGlobal("fetch", f);
    const { getJson, errorDetail } = await import("@/lib/api");
    const e = await getJson("/api/debts?x=1").catch((x) => x);
    expect(errorDetail(e)).toBe("/api/debts · 500 · P2024");
  });
  it("401 n'est pas retenté", async () => {
    const f = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ error: "Non connecté" }), { status: 401 }));
    vi.stubGlobal("fetch", f);
    const { getJson } = await import("@/lib/api");
    await getJson("/api/debts").catch(() => null);
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("écritures : rejouées seulement si la base n'a pas été atteinte", () => {
  it("P2024 (aucune connexion libre) sur create : rejoué, aboutit", async () => {
    let n = 0;
    const r = await withReadRetry("create", async () => { if (n++ === 0) throw Object.assign(new Error("pool"), { code: "P2024" }); return { id: "a" }; });
    expect(r).toEqual({ id: "a" }); expect(n).toBe(2);
  });
  it("P1017 (connexion fermée, écriture peut-être faite) sur create : jamais rejoué", async () => {
    let n = 0;
    await expect(withReadRetry("create", async () => { n++; throw Object.assign(new Error("closed"), { code: "P1017" }); })).rejects.toThrow();
    expect(n).toBe(1);
  });
});

describe("connexions serverless", () => {
  it("une connexion par instance sur Vercel, réglage existant respecté, rien hors serverless", async () => {
    const { serverlessUrl } = await import("@/lib/server/dbUrl");
    expect(serverlessUrl("postgres://u:p@h/db", true)).toBe("postgres://u:p@h/db?connection_limit=1&pool_timeout=20");
    expect(serverlessUrl("postgres://u:p@h/db?sslmode=require", true)).toBe("postgres://u:p@h/db?sslmode=require&connection_limit=1&pool_timeout=20");
    expect(serverlessUrl("postgres://u:p@h/db?connection_limit=3", true)).toBe("postgres://u:p@h/db?connection_limit=3");
    expect(serverlessUrl("postgres://u:p@h/db", false)).toBe("postgres://u:p@h/db");
  });
});
