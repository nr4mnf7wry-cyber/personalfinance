import { NextResponse } from "next/server";
import { defaultDrivers, HEALTH_INDEX_FORECAST, INFLATION_ACTUAL_2026, PIVOT_OVERSHOOT, WAGE_INDEXATION_HINT } from "@/lib/fplan/defaults";
import { resolveSettings } from "@/lib/fplan/settingsSchema";
import { requireUser } from "@/lib/server/api";
import { driversPutSchema } from "@/lib/server/fplanSchema";
import { driverFromDb, fdb, planYearParam } from "@/lib/server/fplanStore";
import { readFailed, safeGet, safeRoute, writeFailed } from "@/lib/server/readError";

// Hypothèses par année (indexation, hausse, inflation…) d'une année de plan.
// GET ?planYear → { planYear, saved, drivers, references } : sans hypothèse enregistrée, les valeurs par défaut
// SOURCÉES (lib/fplan/defaults.ts) sont proposées avec origin "default" (null = à compléter, avec `hint`).
async function getHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const planYear = planYearParam(req);
  if (planYear == null) return NextResponse.json({ error: "Année de plan invalide" }, { status: 400 });
  try {
    const rows = await fdb.planDriver.findMany({ where: { userId: auth.userId, planYear }, orderBy: [{ year: "asc" }, { type: "asc" }] });
    const references = { healthIndex: HEALTH_INDEX_FORECAST, inflationActual: INFLATION_ACTUAL_2026, pivotOvershoot: PIVOT_OVERSHOOT, wageIndexationHint: WAGE_INDEXATION_HINT };
    if (rows.length) return NextResponse.json({ planYear, saved: true, drivers: rows.map(driverFromDb), references });
    const settingsRow = await fdb.planSettings.findUnique({ where: { userId: auth.userId } });
    const { settings } = resolveSettings(settingsRow?.data, planYear);
    return NextResponse.json({ planYear, saved: false, drivers: defaultDrivers(planYear, settings.horizon).map((d) => ({ ...d, origin: "default" as const })), references });
  } catch (err) {
    return readFailed("/api/fplan/drivers", err);
  }
}

// PUT { planYear, drivers[] } → remplace en bloc les hypothèses de cette année de plan (les autres années restent).
async function putHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const p = driversPutSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  const { planYear, drivers } = p.data;
  try {
    await fdb.$transaction([
      fdb.planDriver.deleteMany({ where: { userId: auth.userId, planYear } }),
      fdb.planDriver.createMany({ data: drivers.map((d) => ({
        userId: auth.userId, planYear, type: d.type, year: d.year, value: d.value, month: d.month ?? null, target: d.target ?? null,
        sourceLabel: d.source?.label ?? null, sourceUrl: d.source?.url ?? null, sourceDate: d.source?.date ?? null,
      })) }),
    ]);
    const rows = await fdb.planDriver.findMany({ where: { userId: auth.userId, planYear }, orderBy: [{ year: "asc" }, { type: "asc" }] });
    return NextResponse.json({ planYear, saved: true, drivers: rows.map(driverFromDb) });
  } catch (err) {
    return writeFailed("/api/fplan/drivers PUT", err, "Hypothèses non enregistrées. Réessayez dans un instant.");
  }
}
export const PUT = safeRoute("/api/fplan/drivers PUT", putHandler);
export const GET = safeGet("/api/fplan/drivers", getHandler);
