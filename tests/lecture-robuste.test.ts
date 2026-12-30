import { PrismaClientInitializationError } from "@prisma/client/runtime/library";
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
  it("pool réduit par instance sur Vercel, réglage existant respecté, rien hors serverless", async () => {
    const { serverlessUrl } = await import("@/lib/server/dbUrl");
    expect(serverlessUrl("postgres://u:p@h/db", true)).toBe("postgres://u:p@h/db?connection_limit=3&pool_timeout=20");
    expect(serverlessUrl("postgres://u:p@h/db?sslmode=require", true)).toBe("postgres://u:p@h/db?sslmode=require&connection_limit=3&pool_timeout=20");
    expect(serverlessUrl("postgres://u:p@h/db?connection_limit=3&pool_timeout=5", true)).toBe("postgres://u:p@h/db?connection_limit=3&pool_timeout=5");
    expect(serverlessUrl("postgres://u:p@h/db", false)).toBe("postgres://u:p@h/db");
    expect(serverlessUrl(undefined, true)).toBeUndefined();
  });
  it("Prisma Postgres : l'adresse directe devient l'adresse mutualisée, sur Vercel seulement", async () => {
    const { serverlessUrl } = await import("@/lib/server/dbUrl");
    const direct = "postgres://u:p@db.prisma.io:5432/postgres?sslmode=require";
    const pooled = "postgres://u:p@pooled.db.prisma.io:5432/postgres?sslmode=require&pgbouncer=true&connection_limit=5&pool_timeout=20";
    expect(serverlessUrl(direct, true)).toBe(pooled);
    expect(serverlessUrl(direct, true, "postgres://u:p@pooled.db.prisma.io:5432/postgres?sslmode=require")).toBe(pooled);
    expect(serverlessUrl(direct, false)).toBe(direct);
    // autre protocole (Accelerate) : hôte inchangé
    expect(serverlessUrl("prisma+postgres://accelerate.prisma-data.net/?api_key=K", true)).toContain("accelerate.prisma-data.net/?api_key=K");
  });
});

describe("connexion impossible (PrismaClientInitializationError, code rangé dans errorCode)", () => {
  const down = (code?: string, message = "x") => new PrismaClientInitializationError(message, "5", code);
  it("lecture et écriture sont rejouées : aucune requête n'était partie", async () => {
    vi.useFakeTimers();
    for (const op of ["findMany", "create"]) {
      let n = 0;
      const r = withReadRetry(op, async () => { if (n++ < 3) throw down(n === 1 ? "P1001" : undefined); return "ok"; });
      await vi.runAllTimersAsync();
      expect(await r).toBe("ok"); expect(n).toBe(4);
    }
    vi.useRealTimers();
  });
  it("limite mensuelle ou identifiants refusés : pas de nouvel essai", async () => {
    for (const e of [down(undefined, "Failed to identify your database: Your account has restrictions: planLimitReached"), down("P1000")]) {
      let n = 0;
      await expect(withReadRetry("findMany", async () => { n++; throw e; })).rejects.toBe(e);
      expect(n).toBe(1);
    }
  });
  it("le code est nommé, le message d'origine jamais renvoyé", async () => {
    const { dbErrorCode } = await import("@/lib/server/dbError");
    expect(dbErrorCode(down("P1001"))).toBe("P1001");
    expect(dbErrorCode(down(undefined, "FATAL: too many connections for role x"))).toBe("P2037");
    expect(dbErrorCode(down(undefined, "… planLimitReached"))).toBe("QUOTA");
    expect(dbErrorCode(down(undefined, "hôte secret"))).toBe("PrismaClientInitializationError");
    expect(dbErrorCode(Object.assign(new Error("a@b.be"), { code: "P2024" }))).toBe("P2024");
    expect(dbErrorCode(null)).toBe("inconnue");
  });
});
