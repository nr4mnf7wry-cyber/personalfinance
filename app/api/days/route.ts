import { NextResponse } from "next/server";
import { z } from "zod";
import { occurrencesIn } from "@/lib/calendar/fixedCosts";
import { settleOccurrences } from "@/lib/calendar/month";
import { fixedCostsOf } from "@/lib/couple/viewRows";
import { localToday } from "@/lib/dates";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { absorbUndated, recomputeLine } from "@/lib/server/days";
import { foreignIdProblem } from "@/lib/server/ownership";
import { safeGet, safeRoute } from "@/lib/server/readError";
import { usualOf } from "@/lib/server/usual";

const ymOf = (q: URLSearchParams) => { const y = Number(q.get("annee")), m = Number(q.get("mois")); return Number.isInteger(y) && y > 1999 && y < 2101 && m >= 1 && m <= 12 ? { y, m } : null; };

// GET /api/days?annee=2026&mois=12 → tout ce qu'il faut au calendrier d'un mois (une seule requête)
async function getHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const p = ymOf(new URL(req.url).searchParams); if (!p) return NextResponse.json({ error: "Mois invalide" }, { status: 400 });
  const { userId } = auth;
  const all = await prisma.fixedCost.findMany({ where: { userId, archived: false } });
  // Vue d'un prénom, mois d'avant la mise en commun : ses charges fixes, pas la moitié de toutes
  const fixedCosts = auth.view ? fixedCostsOf(all, auth.view.id, auth.from, `${p.y}-${String(p.m).padStart(2, "0")}`) : all;
  // Charges fixes « payées automatiquement » dont la date est passée : enregistrées une fois (statut visible « auto »)
  const today = localToday(); // jour à Bruxelles (Vercel tourne en UTC)
  const existing = await prisma.dayEntry.findMany({ where: { userId, year: p.y, month: p.m } });
  const auto = auth.view ? [] : occurrencesIn(fixedCosts as any, p.y, p.m).filter((o) => !o.unscheduled && o.date <= today && (fixedCosts.find((f) => f.id === o.fixedCostId)?.autoPaid) && !existing.some((d) => d.fixedCostId === o.fixedCostId));
  // Déjà saisie (total du mois de sa catégorie, ou ligne datée du même montant) : elle n'est pas enregistrée une seconde fois
  const settled = auto.length ? new Set(settleOccurrences(occurrencesIn(fixedCosts as any, p.y, p.m), existing as any, await prisma.monthEntry.findMany({ where: { userId, year: p.y, month: p.m, group: "fixes" } }),
    new Set((await prisma.plannedItem.findMany({ where: { userId, year: p.y, month: p.m, paidEntryId: { not: null } }, select: { paidEntryId: true } })).map((x) => x.paidEntryId!))).filter((o) => o.paid || o.covered > 0).map((o) => o.fixedCostId)) : null;
  const due = auto.filter((o) => !settled!.has(o.fixedCostId));
  for (const o of due) {
    await prisma.dayEntry.create({ data: { userId, date: o.date, year: p.y, month: p.m, group: "fixes", category: o.category, amount: o.amount, fixedCostId: o.fixedCostId, note: "Payée automatiquement", pastOwnerId: fixedCosts.find((f) => f.id === o.fixedCostId)?.pastOwnerId ?? null } });
    await recomputeLine(prisma, { userId, year: p.y, month: p.m, group: "fixes", category: o.category, subCategory: "" });
  }
  const goalIds = (await prisma.goal.findMany({ where: { userId }, select: { id: true } })).map((g) => g.id);
  const [days, lines, flow, balance, planned, contributions, usual] = await Promise.all([
    due.length ? prisma.dayEntry.findMany({ where: { userId, year: p.y, month: p.m } }) : Promise.resolve(existing),
    prisma.monthEntry.findMany({ where: { userId, year: p.y, month: p.m }, select: { year: true, month: true, group: true, category: true, subCategory: true, amount: true, undated: true, projectId: true, pastShare: true } }).then((rows) => rows.filter((r) => !("other" in r))),
    prisma.monthFlow.findUnique({ where: { userId_year_month: { userId, year: p.y, month: p.m } } }),
    prisma.monthBalance.findUnique({ where: { userId_year_month: { userId, year: p.y, month: p.m } } }),
    prisma.plannedItem.findMany({ where: { userId, year: p.y, month: p.m } }),
    goalIds.length ? prisma.goalContribution.findMany({ where: { goalId: { in: goalIds }, year: p.y, month: p.m } }) : Promise.resolve([]),
    usualOf(userId, p.y, p.m),
  ]);
  return NextResponse.json({ days, lines, fixedCosts, flow, balance, planned, contributions, usual });
}

const createSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), group: z.enum(["revenus", "fixes", "variables"]), category: z.string().min(1).max(120), subCategory: z.string().max(120).optional(),
  amount: z.number().finite().positive("Montant positif requis"), note: z.string().max(200).nullable().optional(),
  projectId: z.string().max(64).nullable().optional(), projectLineId: z.string().max(64).nullable().optional(), accountId: z.string().max(64).nullable().optional(), fixedCostId: z.string().max(64).nullable().optional(),
});

// POST /api/days → nouvelle ligne datée ; la ligne mensuelle de la catégorie est recalculée dans la même transaction
async function postHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const d = parsed.data; const { userId } = auth;
  const [y, m] = d.date.split("-").map(Number);
  // Projet, ligne de projet, compte et charge fixe : uniquement ceux de l'utilisateur
  const foreign = await foreignIdProblem(userId, { projectId: d.projectId, projectLineId: d.projectId ? d.projectLineId : null, accountId: d.accountId, fixedCostId: d.fixedCostId });
  if (foreign) return NextResponse.json({ error: foreign }, { status: 404 });
  const key = { userId, year: y, month: m, group: d.group, category: d.category, subCategory: d.subCategory ?? "" };
  const out = await prisma.$transaction(async (tx) => {
    // Charge fixe déjà comprise dans le total du mois : elle reçoit une date, elle ne s'ajoute pas
    if (d.fixedCostId) await absorbUndated(tx, key, d.fixedCostId, d.amount);
    const e = await tx.dayEntry.create({ data: { userId, year: y, month: m, date: d.date, group: d.group, category: d.category, subCategory: d.subCategory ?? "", amount: d.amount, note: d.note ?? null,
      projectId: d.projectId ?? null, projectLineId: d.projectId ? d.projectLineId ?? null : null, accountId: d.accountId ?? null, fixedCostId: d.fixedCostId ?? null } });
    await recomputeLine(tx, key);
    return e;
  });
  return NextResponse.json(out);
}

export const GET = safeGet("/api/days", getHandler);
export const POST = safeRoute("/api/days POST", postHandler);
