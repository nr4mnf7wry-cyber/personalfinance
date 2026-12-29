import { NextResponse } from "next/server";
import { z } from "zod";
import { fixedCostFields } from "@/lib/calendar/schema";
import { monthKey } from "@/lib/month";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { foreignIdProblem } from "@/lib/server/ownership";
import { safeRoute } from "@/lib/server/readError";

const patchSchema = z.object({
  ...Object.fromEntries(Object.entries(fixedCostFields).map(([k, v]) => [k, (v as z.ZodTypeAny).optional()])),
  // « Modifier pour ce mois » (exception) ou « pour tous les mois suivants » (nouvelle version à partir de ce mois)
  scope: z.enum(["month", "future", "all"]).default("all"), year: z.number().int().optional(), month: z.number().int().min(1).max(12).optional(),
  skip: z.boolean().optional(),
  // Planificateur : sans date ce mois-ci (« À planifier ») ; ou exception du mois remise telle quelle (annulation)
  unscheduled: z.boolean().optional(),
  override: z.object({ amount: z.number().finite().positive().optional(), day: z.number().int().min(1).max(31).optional(), skip: z.boolean().optional(), unscheduled: z.boolean().optional() }).nullable().optional(),
});

async function own(userId: string, id: string) { const f = await prisma.fixedCost.findUnique({ where: { id } }); return f && f.userId === userId ? f : null; }

async function patchHandler(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const f = await own(auth.userId, params.id); if (!f) return NextResponse.json({ error: "Charge fixe introuvable" }, { status: 404 });
  const p = patchSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  const { scope, year, month, skip, unscheduled, override, ...d } = p.data as any;
  if (scope !== "all" && (year == null || month == null)) return NextResponse.json({ error: "Mois requis" }, { status: 400 });
  const foreign = await foreignIdProblem(auth.userId, { debtId: d.debtId });
  if (foreign) return NextResponse.json({ error: foreign }, { status: 404 });
  if (scope === "month") {
    const o = { ...((f.overrides as any) ?? {}) }; const k = monthKey(year, month);
    if (override !== undefined) { if (override === null) delete o[k]; else o[k] = override; }
    else {
      o[k] = { ...(o[k] ?? {}), ...(d.amount != null ? { amount: d.amount } : {}), ...(d.dayOfMonth != null ? { day: d.dayOfMonth, unscheduled: false } : {}), ...(skip != null ? { skip } : {}), ...(unscheduled != null ? { unscheduled } : {}) };
      if (o[k].unscheduled === false) delete o[k].unscheduled;
    }
    return NextResponse.json(await prisma.fixedCost.update({ where: { id: f.id }, data: { overrides: o } }));
  }
  if (scope === "future" && (year * 12 + month) > (f.startYear * 12 + f.startMonth)) {
    // l'ancienne version s'arrête le mois précédent ; l'historique déjà payé reste intact
    const prev = new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10);
    const [, nf] = await prisma.$transaction([
      prisma.fixedCost.update({ where: { id: f.id }, data: { endDate: prev } }),
      prisma.fixedCost.create({ data: { userId: auth.userId, name: d.name ?? f.name, category: d.category ?? f.category, amount: d.amount ?? f.amount, dayOfMonth: d.dayOfMonth ?? f.dayOfMonth,
        frequency: d.frequency ?? f.frequency, startYear: year, startMonth: month, endDate: d.endDate !== undefined ? d.endDate : f.endDate, debtId: d.debtId !== undefined ? d.debtId : f.debtId,
        autoPaid: d.autoPaid ?? f.autoPaid, provision: d.provision ?? f.provision, confirmed: true } }),
    ]);
    return NextResponse.json(nf);
  }
  return NextResponse.json(await prisma.fixedCost.update({ where: { id: f.id }, data: d }));
}

// DELETE → archivée (récupérable) ; les paiements déjà saisis restent.
// ?annuler=1 (annulation d'un « tous les mois suivants » qui vient d'être fait) : la nouvelle version est retirée
// si aucun paiement n'y est rattaché, et l'ancienne reprend (fin rétablie).
async function deleteHandler(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const f = await own(auth.userId, params.id); if (!f) return NextResponse.json({ error: "Charge fixe introuvable" }, { status: 404 });
  const q = new URL(req.url).searchParams;
  if (q.get("annuler") === "1") {
    const paid = await prisma.dayEntry.findFirst({ where: { userId: auth.userId, fixedCostId: f.id } });
    if (paid) return NextResponse.json({ error: "Des paiements sont rattachés à cette version" }, { status: 409 });
    const prev = q.get("precedente"); const prevEnd = q.get("fin");
    await prisma.$transaction(async (tx) => {
      await tx.fixedCost.delete({ where: { id: f.id } });
      if (prev) { const o = await tx.fixedCost.findUnique({ where: { id: prev } }); if (o && o.userId === auth.userId) await tx.fixedCost.update({ where: { id: prev }, data: { endDate: prevEnd || null } }); }
    });
    return NextResponse.json({ ok: true });
  }
  await prisma.fixedCost.update({ where: { id: f.id }, data: { archived: true } });
  return NextResponse.json({ ok: true });
}
export const PATCH = safeRoute("/api/fixed-costs/[id] PATCH", patchHandler);
export const DELETE = safeRoute("/api/fixed-costs/[id] DELETE", deleteHandler);
