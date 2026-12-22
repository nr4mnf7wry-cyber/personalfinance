import { NextResponse } from "next/server";
import { z } from "zod";
import { fixedCostFields } from "@/lib/calendar/schema";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";

const ym = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;
const patchSchema = z.object({
  ...Object.fromEntries(Object.entries(fixedCostFields).map(([k, v]) => [k, (v as z.ZodTypeAny).optional()])),
  // « Modifier pour ce mois » (exception) ou « pour tous les mois suivants » (nouvelle version à partir de ce mois)
  scope: z.enum(["month", "future", "all"]).default("all"), year: z.number().int().optional(), month: z.number().int().min(1).max(12).optional(),
  skip: z.boolean().optional(),
});

async function own(userId: string, id: string) { const f = await prisma.fixedCost.findUnique({ where: { id } }); return f && f.userId === userId ? f : null; }

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const f = await own(auth.userId, params.id); if (!f) return NextResponse.json({ error: "Charge fixe introuvable" }, { status: 404 });
  const p = patchSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  const { scope, year, month, skip, ...d } = p.data as any;
  if (scope !== "all" && (year == null || month == null)) return NextResponse.json({ error: "Mois requis" }, { status: 400 });
  if (scope === "month") {
    const o = { ...((f.overrides as any) ?? {}) }; o[ym(year, month)] = { ...(o[ym(year, month)] ?? {}), ...(d.amount != null ? { amount: d.amount } : {}), ...(d.dayOfMonth != null ? { day: d.dayOfMonth } : {}), ...(skip != null ? { skip } : {}) };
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

// DELETE → archivée (récupérable) ; les paiements déjà saisis restent
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const f = await own(auth.userId, params.id); if (!f) return NextResponse.json({ error: "Charge fixe introuvable" }, { status: 404 });
  await prisma.fixedCost.update({ where: { id: f.id }, data: { archived: true } });
  return NextResponse.json({ ok: true });
}
