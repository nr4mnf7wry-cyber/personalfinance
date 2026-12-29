// Plan pluriannuel : accès base de données et conversions ligne ↔ contrat SPEC.
import { prisma } from "@/lib/prisma";

// Modèles ajoutés par la migration 20261229090000_plan_pluriannuel : le client Prisma généré ne les connaît pas encore
// dans cet environnement. Accès typé lâchement ICI SEULEMENT (à retirer après `prisma generate`).
export const fdb = prisma as any;

export const nextPlanYear = (d = new Date()) => d.getFullYear() + 1;

/** ?planYear=AAAA (défaut : l'an prochain). null si invalide. */
export function planYearParam(req: Request): number | null {
  const raw = new URL(req.url).searchParams.get("planYear");
  if (raw == null) return nextPlanYear();
  const y = Number(raw);
  return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : null;
}

type LineIn = {
  key: string; group: string; label: string; parent?: string | null; pillar?: string | null; person?: string | null; method: string;
  methodOverridden?: boolean; phasing: unknown; source: { kind: string; id?: string }; order?: number;
  cells: { year: number; refValue: number | null; userValue: number | null; overridden: boolean; note?: string | null; baseRefAtOverride?: number | null; months?: (number | null)[] | null }[];
};
/**
 * Lignes et cellules d'une version en lignes plates pour `createMany` : 3 requêtes au total au lieu d'une par ligne et
 * par cellule (≈ 600 INSERT pour un plan de 10 ans, qui dépassaient le délai de 5 s d'une transaction interactive).
 * Les identifiants sont créés ici pour relier les cellules à leur ligne sans relire la base.
 */
export function versionRows(versionId: string, lines: LineIn[], newId: () => string = () => crypto.randomUUID()) {
  const lineRows: Record<string, unknown>[] = [];
  const cellRows: Record<string, unknown>[] = [];
  lines.forEach((l, i) => {
    const { cells, ...line } = lineToDb(l, i);
    const id = newId();
    lineRows.push({ id, versionId, ...line });
    for (const c of cells.create) cellRows.push({ lineId: id, ...c });
  });
  return { lineRows, cellRows };
}

export function lineToDb(l: LineIn, i: number) {
  return {
    key: l.key, group: l.group, label: l.label, parentKey: l.parent ?? null, pillar: l.pillar ?? null, person: l.person ?? null, method: l.method,
    methodOverridden: l.methodOverridden ?? false, phasing: l.phasing, sourceKind: l.source.kind, sourceId: l.source.id ?? null, order: l.order ?? i,
    cells: { create: l.cells.map((c) => ({ year: c.year, refValue: c.refValue, userValue: c.userValue, overridden: c.overridden, note: c.note ?? null, baseRefAtOverride: c.baseRefAtOverride ?? null, months: c.months ?? undefined })) },
  };
}
export function lineFromDb(l: any) {
  return {
    key: l.key, group: l.group, label: l.label, parent: l.parentKey ?? undefined, pillar: l.pillar ?? null, person: l.person ?? null, method: l.method,
    methodOverridden: l.methodOverridden, phasing: l.phasing, source: { kind: l.sourceKind, ...(l.sourceId ? { id: l.sourceId } : {}) }, order: l.order,
    cells: (l.cells ?? []).map((c: any) => ({ year: c.year, refValue: c.refValue, userValue: c.userValue, overridden: c.overridden, note: c.note, baseRefAtOverride: c.baseRefAtOverride, months: c.months ?? null }))
      .sort((a: any, b: any) => a.year - b.year),
  };
}
export function versionSummary(v: any) {
  return {
    id: v.id, label: v.label, type: v.type, status: v.status, baseYear: v.baseYear, horizon: v.horizon,
    asOf: { year: v.asOfYear, month: v.asOfMonth }, createdAt: v.createdAt instanceof Date ? v.createdAt.toISOString() : v.createdAt, checks: v.checks ?? [],
  };
}
export function driverFromDb(d: any) {
  return {
    id: d.id, type: d.type, year: d.year, value: d.value, month: d.month ?? null, target: d.target ?? null,
    source: d.sourceLabel && d.sourceDate ? { label: d.sourceLabel, ...(d.sourceUrl ? { url: d.sourceUrl } : {}), date: d.sourceDate } : null, origin: "user" as const,
  };
}
