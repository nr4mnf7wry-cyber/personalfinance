import { NextResponse } from "next/server";
import { pensionDefault, resolveSettings, storedSettingsSchema } from "@/lib/fplan/settingsSchema";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { settingsPutSchema } from "@/lib/server/fplanSchema";
import { fdb, planYearParam } from "@/lib/server/fplanStore";
import { readFailed, safeGet, safeRoute, writeFailed } from "@/lib/server/readError";
import type { TaxParam } from "@/lib/tax/params";

// Hypothèses de planification, versionnées par année de plan (?planYear=AAAA, défaut : l'an prochain).
// GET → { planYear, settings, origin: saved|inherited|default, inheritedFrom, updatedAt, pension } ;
// `pension` = plafond d'épargne-pension de l'année (Fiscalité) utilisé quand allocation.pensionAmount est null.
async function getHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const planYear = planYearParam(req);
  if (planYear == null) return NextResponse.json({ error: "Année de plan invalide" }, { status: 400 });
  try {
    const [row, user] = await Promise.all([
      fdb.planSettings.findUnique({ where: { userId: auth.userId } }),
      prisma.user.findUnique({ where: { id: auth.userId }, select: { preferences: true } }),
    ]);
    const resolved = resolveSettings(row?.data, planYear);
    const regime = ((user?.preferences as { pensionRegime?: Record<string, "30" | "25"> } | null)?.pensionRegime?.[String(planYear)]) ?? "30";
    const params = await prisma.taxParameter.findMany({ where: { key: `pension.ceiling_${regime}`, incomeYear: planYear } });
    const taxParams = params.map((p) => ({ ...p, checkedAt: p.checkedAt ? p.checkedAt.toISOString().slice(0, 10) : null })) as unknown as TaxParam[];
    return NextResponse.json({ ...resolved, updatedAt: row?.updatedAt ?? null, pension: pensionDefault(taxParams, planYear, regime) });
  } catch (err) {
    return readFailed("/api/fplan/settings", err);
  }
}

// PUT { planYear, settings } → enregistre les réglages de CETTE année de plan (les autres années restent inchangées).
async function putHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const p = settingsPutSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  try {
    const row = await fdb.planSettings.findUnique({ where: { userId: auth.userId } });
    const cur = storedSettingsSchema.safeParse(row?.data);
    const data = { byYear: { ...(cur.success ? cur.data.byYear : {}), [String(p.data.planYear)]: p.data.settings } };
    const saved = await fdb.planSettings.upsert({ where: { userId: auth.userId }, update: { data }, create: { userId: auth.userId, data } });
    return NextResponse.json({ planYear: p.data.planYear, settings: p.data.settings, origin: "saved", inheritedFrom: null, updatedAt: saved.updatedAt });
  } catch (err) {
    return writeFailed("/api/fplan/settings PUT", err, "Hypothèses non enregistrées. Réessayez dans un instant.");
  }
}
export const PUT = safeRoute("/api/fplan/settings PUT", putHandler);
export const GET = safeGet("/api/fplan/settings", getHandler);
