// Renommer une catégorie, la changer de groupe, ou la réunir avec une autre : tout ce qui la cite par son nom suit
// (totaux du mois, lignes datées, prévisions, charges fixes, objectifs, plan). Une seule transaction, une seule trace.
import { addCell, joinCategory, type Row } from "@/lib/couple/dataset";
import type { Member } from "@/lib/couple/names";
import { r2 } from "@/lib/num";
import { prismaBase } from "@/lib/prisma";
import { currentRequest, type Change } from "@/lib/server/context";

type Cat = { id: string; group: string; name: string };
type Place = { group: string; name: string };
const PREFIX: Record<string, string> = { revenus: "rev", fixes: "fix", variables: "var" };
const keyOf = (c: Place) => (PREFIX[c.group] ? `${PREFIX[c.group]}:cat:${c.name}` : null);

type Shares = Record<string, number> | null;
/** Deux totaux du même mois réunis (pur) : montants et parts sans date additionnés ; `pins` : dépense d'un projet, sortie du
 *  total pour ne pas attribuer au projet le montant de l'autre ligne. */
export function uniteEntries(x: Row, y: Row, members: string[] = []): { data: Row; pins: { projectId: string; projectLineId: string | null; amount: number; pastOwnerId: string | null }[] } {
  const own = (r: Row) => r.undated ?? r.amount; let u = own(x), v = own(y);
  const apart = (x.projectId ?? null) !== (y.projectId ?? null) || (x.projectLineId ?? null) !== (y.projectLineId ?? null); const pins: ReturnType<typeof uniteEntries>["pins"] = [];
  const pin = (r: Row, part: number) => { if (!r.projectId || part <= 0) return part;
    const only = Object.entries((r.pastShare as Shares) ?? {}).filter(([, s]) => s > 0); pins.push({ projectId: r.projectId, projectLineId: r.projectLineId ?? null, amount: r2(part), pastOwnerId: only.length === 1 ? only[0][0] : null }); return 0; };
  if (apart) { u = pin(x, u); v = pin(y, v); }
  const amount = r2(x.amount + y.amount), undated = r2(u + v);
  // Avant le premier mois commun : part de chacun, au prorata des montants sans date (absente = moitié chacun)
  const half: Shares = members.length ? Object.fromEntries(members.map((m) => [m, 1 / members.length])) : null; const sx = (x.pastShare as Shares) ?? half, sy = (y.pastShare as Shares) ?? half;
  const pastShare = (x.pastShare ?? y.pastShare) == null || !sx || !sy ? null : u + v === 0 ? sx : Object.fromEntries(Array.from(new Set([...Object.keys(sx), ...Object.keys(sy)])).map((m) => [m, ((sx[m] ?? 0) * u + (sy[m] ?? 0) * v) / (u + v)]));
  return { pins, data: { amount, undated: Math.abs(undated - amount) < 0.005 ? null : undated, pastShare, tags: Array.from(new Set([...(x.tags ?? []), ...(y.tags ?? [])])), ...(apart ? { projectId: null, projectLineId: null } : {}), transactionId: x.transactionId ?? y.transactionId ?? null } };
}

const note = (label: string, recordId: string, changes: Change[]) => currentRequest()?.log.push({ model: "Category", recordId, action: "update", label, changes });

/** `into` : catégorie existante qui reçoit les montants de `from` (supprimée ensuite) ; sinon `from` prend le nom et le groupe `to`. */
export async function moveCategory(userId: string, from: Cat, to: Place, opts: { into?: string; couple?: Member[] | null } = {}): Promise<void> {
  await prismaBase.$transaction(async (db: any) => {
    const at = { userId, group: from.group, category: from.name }, there = { group: to.group, category: to.name };
    // Totaux du mois : déplacés, ou additionnés à ceux de la catégorie qui les reçoit
    const rows: Row[] = await db.monthEntry.findMany({ where: at }); const taken: Row[] = await db.monthEntry.findMany({ where: { userId, ...there } });
    const twin = new Map(taken.map((r) => [`${r.year}|${r.month}|${r.subCategory}`, r]));
    for (const y of rows) {
      const x = twin.get(`${y.year}|${y.month}|${y.subCategory}`); if (!x) continue;
      const { data, pins } = uniteEntries(x, y, opts.couple?.map((m) => m.id));
      await db.monthEntry.delete({ where: { id: y.id } }); const { pastShare, ...rest } = data;
      await db.monthEntry.update({ where: { id: x.id }, data: { ...rest, ...(pastShare ? { pastShare } : {}) } });
      if (pins.length) await db.dayEntry.createMany({ data: pins.map((p) => ({ userId, date: `${y.year}-${String(y.month).padStart(2, "0")}-${new Date(y.year, y.month, 0).getDate()}`, year: y.year, month: y.month, ...there, subCategory: y.subCategory, ...p })) });
    }
    await db.monthEntry.updateMany({ where: at, data: there });
    await db.dayEntry.updateMany({ where: at, data: there });
    await db.plannedItem.updateMany({ where: { ...at, name: from.name }, data: { ...there, name: to.name } }); await db.plannedItem.updateMany({ where: at, data: there });
    if (from.group === "fixes" && to.group === "fixes") { await db.fixedCost.updateMany({ where: { userId, category: from.name, name: from.name }, data: { category: to.name, name: to.name } }); await db.fixedCost.updateMany({ where: { userId, category: from.name }, data: { category: to.name } }); }
    if (from.group !== "revenus") await db.goal.updateMany({ where: { userId, linkedCategory: from.name }, data: { linkedCategory: to.name } });
    // Plan : la ligne garde ses montants ; réunie, ses cases s'ajoutent à celles de l'autre
    const a = keyOf(from), b = keyOf(to);
    if (a && b && a !== b) {
      const lines: Row[] = await db.planLine.findMany({ where: { key: { in: [a, b] }, version: { userId } }, include: { cells: true } });
      for (const l of lines.filter((q) => q.key === a)) {
        const other = lines.find((q) => q.key === b && q.versionId === l.versionId);
        if (!other) { await db.planLine.update({ where: { id: l.id }, data: { key: b, group: to.group, sourceId: to.name, ...(l.label === from.name ? { label: to.name } : {}), ...(from.group !== to.group ? { parentKey: null, pillar: null } : {}) } }); continue; }
        for (const c of l.cells as Row[]) {
          const x = (other.cells as Row[]).find((q) => q.year === c.year); if (!x) { await db.planCell.update({ where: { id: c.id }, data: { lineId: other.id } }); continue; }
          const s = addCell(x, c); await db.planCell.update({ where: { id: x.id }, data: { refValue: s.refValue, userValue: s.userValue, overridden: s.overridden, baseRefAtOverride: s.baseRefAtOverride, note: s.note, ...(s.months ? { months: s.months } : {}) } });
        }
        await db.planLine.delete({ where: { id: l.id } });
      }
      await db.planLine.updateMany({ where: { parentKey: a, version: { userId } }, data: { parentKey: b } });
      await db.planDriver.updateMany({ where: { userId, target: a }, data: { target: b } });
      for (const e of await db.lifeEvent.findMany({ where: { userId } })) if (Array.isArray(e.effects) && e.effects.some((f: Row) => f.line === a)) await db.lifeEvent.update({ where: { id: e.id }, data: { effects: e.effects.map((f: Row) => (f.line === a ? { ...f, line: b } : f)) } });
    }
    if (!opts.into) { await db.category.update({ where: { id: from.id }, data: { name: to.name, group: to.group } }); return; }
    // La catégorie réunie disparaît : ses réglages, son prêt et ses comptes passent à l'autre
    const [x, c] = await Promise.all([db.category.findUniqueOrThrow({ where: { id: opts.into } }), db.category.findUniqueOrThrow({ where: { id: from.id } })]);
    const loans: Row[] = await db.debt.findMany({ where: { userId, linkedCategoryId: { in: [from.id, opts.into] } }, select: { id: true, linkedCategoryId: true } });
    const mine = loans.find((d) => d.linkedCategoryId === from.id); if (mine) await db.debt.update({ where: { id: mine.id }, data: { linkedCategoryId: loans.some((d) => d.linkedCategoryId === opts.into) ? null : opts.into } });
    for (const acc of await db.bankAccount.findMany({ where: { userId, categoryIds: { has: from.id } }, select: { id: true, categoryIds: true } })) await db.bankAccount.update({ where: { id: acc.id }, data: { categoryIds: Array.from(new Set(acc.categoryIds.map((i: string) => (i === from.id ? opts.into! : i)))) } });
    await db.category.update({ where: { id: opts.into }, data: joinCategory(x, c) });
    await db.category.delete({ where: { id: from.id } });
  }, { maxWait: 10_000, timeout: 30_000 });
  if (opts.into) note(from.name, opts.into, [{ f: "Réunie avec", from: null, to: to.name, t: "text" }]);
  else note(to.name, from.id, [...(from.name !== to.name ? [{ f: "Nom", from: from.name, to: to.name, t: "text" } as Change] : []), ...(from.group !== to.group ? [{ f: "Groupe", from: from.group, to: to.group, t: "text" } as Change] : [])]);
}
