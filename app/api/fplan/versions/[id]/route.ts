import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/api";
import { versionPatchSchema } from "@/lib/server/fplanSchema";
import { fdb, lineFromDb, versionSummary } from "@/lib/server/fplanStore";
import { logRouteError } from "@/lib/server/logError";
import { readFailed } from "@/lib/server/readError";

const NOT_FOUND = () => NextResponse.json({ error: "Version introuvable" }, { status: 404 });

// GET → { ...VersionSummary, settingsSnapshot, lines: PlanLine & { order, cells[] } } (version de l'utilisateur uniquement)
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  try {
    const v = await fdb.planVersion.findFirst({ where: { id: params.id, userId: auth.userId }, include: { lines: { include: { cells: true }, orderBy: { order: "asc" } } } });
    if (!v) return NOT_FOUND();
    return NextResponse.json({ ...versionSummary(v), settingsSnapshot: v.settingsSnapshot, lines: v.lines.map(lineFromDb) });
  } catch (err) {
    return readFailed("/api/fplan/versions/[id]", err);
  }
}

// PATCH { status?, label? } : activer une version archive l'ancienne version active (même année de base, même type).
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const p = versionPatchSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  try {
    const own = await fdb.planVersion.findFirst({ where: { id: params.id, userId: auth.userId } });
    if (!own) return NOT_FOUND();
    const updated = await fdb.$transaction(async (tx: typeof fdb) => {
      if (p.data.status === "active") {
        await tx.planVersion.updateMany({ where: { userId: auth.userId, baseYear: own.baseYear, type: own.type, status: "active", id: { not: own.id } }, data: { status: "archived" } });
      }
      return tx.planVersion.update({ where: { id: own.id }, data: p.data });
    });
    return NextResponse.json(versionSummary(updated));
  } catch (err) {
    logRouteError("/api/fplan/versions PATCH", err);
    return NextResponse.json({ error: "Version non modifiée. Réessayez dans un instant." }, { status: 500 });
  }
}

// DELETE → archive (jamais d'effacement : une version reste consultable pour la comparaison).
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  try {
    const r = await fdb.planVersion.updateMany({ where: { id: params.id, userId: auth.userId }, data: { status: "archived" } });
    return r.count ? NextResponse.json({ ok: true, status: "archived" }) : NOT_FOUND();
  } catch (err) {
    logRouteError("/api/fplan/versions DELETE", err);
    return NextResponse.json({ error: "Version non archivée. Réessayez dans un instant." }, { status: 500 });
  }
}
