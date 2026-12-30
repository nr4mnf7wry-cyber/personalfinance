import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/api";
import { blockingChecks, versionPostSchema } from "@/lib/server/fplanSchema";
import { fdb, versionRows, versionSummary } from "@/lib/server/fplanStore";
import { readFailed, safeGet, safeRoute, writeFailed } from "@/lib/server/readError";

// Versions du plan. GET (?baseYear=AAAA facultatif) → { versions: VersionSummary[] } (sans les lignes, plus récentes d'abord).
async function getHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const raw = new URL(req.url).searchParams.get("baseYear");
  const baseYear = raw == null ? null : Number(raw);
  if (baseYear != null && !(Number.isInteger(baseYear) && baseYear >= 2000 && baseYear <= 2100)) return NextResponse.json({ error: "Année invalide" }, { status: 400 });
  try {
    const rows = await fdb.planVersion.findMany({ where: { userId: auth.userId, ...(baseYear != null ? { baseYear } : {}) }, orderBy: { createdAt: "desc" } });
    return NextResponse.json({ versions: rows.map(versionSummary) });
  } catch (err) {
    return readFailed("/api/fplan/versions", err);
  }
}

// POST → enregistre une version (lignes + cellules + contrôles). Refus 409 si un contrôle est de niveau « error »,
// sauf `acknowledge: true`. `activate: true` → version active ; l'ancienne version active (même année, même type) est archivée.
async function postHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const p = versionPostSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  const v = p.data;
  const blocking = blockingChecks(v.checks, v.acknowledge);
  if (blocking) return NextResponse.json({ error: "Contrôles en erreur : confirmez pour enregistrer quand même.", code: "checks_error", errors: blocking }, { status: 409 });
  if (new Set(v.lines.map((l) => l.key)).size !== v.lines.length) return NextResponse.json({ error: "Ligne en double" }, { status: 400 });
  // Années des cellules : atterrissage N (= baseYear − 1) à N+X ; chacune une seule fois par ligne
  const outside = v.lines.some((l) => l.cells.some((c) => c.year < v.baseYear - 1 || c.year > v.baseYear + v.horizon - 1) || new Set(l.cells.map((c) => c.year)).size !== l.cells.length);
  if (outside) return NextResponse.json({ error: "Année de cellule hors horizon ou en double" }, { status: 400 });
  try {
    // Transaction groupée (pas interactive) : la version, ses lignes et ses cellules sont écrites ensemble ou pas du tout.
    const id = crypto.randomUUID();
    const { lineRows, cellRows } = versionRows(id, v.lines);
    const ops = [
      ...(v.activate ? [fdb.planVersion.updateMany({ where: { userId: auth.userId, baseYear: v.baseYear, type: v.type, status: "active" }, data: { status: "archived" } })] : []),
      fdb.planVersion.create({ data: {
        id, userId: auth.userId, label: v.label, type: v.type, status: v.activate ? "active" : "draft", baseYear: v.baseYear, horizon: v.horizon,
        asOfYear: v.asOf.year, asOfMonth: v.asOf.month, settingsSnapshot: v.settingsSnapshot, checks: v.checks,
      } }),
      fdb.planLine.createMany({ data: lineRows }),
      fdb.planCell.createMany({ data: cellRows }),
    ];
    const results = await fdb.$transaction(ops);
    const created = results[v.activate ? 1 : 0];
    return NextResponse.json(versionSummary(created));
  } catch (err) {
    return writeFailed("/api/fplan/versions POST", err, "Version non enregistrée. Réessayez dans un instant.");
  }
}
export const POST = safeRoute("/api/fplan/versions POST", postHandler);
export const GET = safeGet("/api/fplan/versions", getHandler);
