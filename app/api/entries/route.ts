import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { currentRequest } from "@/lib/server/context";
import { ownerData } from "@/lib/server/owner";
import { readFailed, safeGet, safeRoute } from "@/lib/server/readError";

// GET /api/entries?year=2025            -> toutes les lignes de l'année
// GET /api/entries?year=2025&month=6    -> toutes les lignes du mois
async function getHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(req.url);
  const year = searchParams.get("year");
  const month = searchParams.get("month");

  try {
    const entries = await prisma.monthEntry.findMany({
      where: {
        userId: auth.userId,
        ...(year ? { year: Number(year) } : {}),
        ...(month ? { month: Number(month) } : {}),
      },
      orderBy: [{ year: "asc" }, { month: "asc" }],
    });
    return NextResponse.json(entries);
  } catch (err) {
    return readFailed("/api/entries", err, "Lecture des montants du mois impossible.");
  }
}

// DELETE /api/entries                              -> supprime TOUT l'historique de l'utilisateur
// DELETE /api/entries?group=fixes&category=Loyer    -> supprime uniquement cette ligne (tous les mois)
async function deleteHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const { searchParams } = new URL(req.url);
  const group = searchParams.get("group");
  const category = searchParams.get("category");

  const result = await prisma.monthEntry.deleteMany({
    where: {
      userId,
      ...(group ? { group } : {}),
      ...(category ? { category } : {}),
    },
  });

  return NextResponse.json({ deleted: result.count });
}

const lineSchema = z.object({
  group: z.enum(["revenus", "fixes", "variables", "epargne"]),
  category: z.string().min(1).max(200),
  subCategory: z.string().max(200).nullable().optional(),
  // null = « aucune valeur saisie » : la ligne du mois est supprimée (différent de 0 €)
  amount: z.number().nullable(),
  tags: z.array(z.string().max(60)).max(20).optional(),
  // Projet lié (tag « Projet ») : undefined = inchangé, null = détaché
  projectId: z.string().max(64).nullable().optional(),
  projectLineId: z.string().max(64).nullable().optional(),
  // charge fixe reportée du mois précédent, sans saisie (historique du compte à deux)
  carried: z.boolean().optional(),
  // si présent, alimente/complète une transaction d'investissement
  investment: z
    .object({
      ticker: z.string().min(1).max(40),
      label: z.string().max(200).optional(),
      quantity: z.number(),
      unitPrice: z.number(),
      currency: z.string().max(10).optional(),
      sector: z.string().max(200).optional(),
    })
    .optional(),
});

const bodySchema = z.object({
  year: z.number(),
  month: z.number().min(1).max(12),
  lines: z.array(lineSchema).max(500),
});

// POST /api/entries  -> upsert de toutes les lignes d'un mois en une fois
async function postHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const parsed = bodySchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const { year, month, lines } = parsed.data;
  const ctx = currentRequest(); if (ctx) ctx.carried = new Set(lines.filter((l) => l.carried).map((l) => `${l.group}|${l.category}`));

  // Récupère les flags des catégories de l'utilisateur (isInvestment, isAdjustment)
  const categories = await prisma.category.findMany({ where: { userId } });
  const categoryFlags = new Map(categories.map((c) => [`${c.group}:${c.name}`, c]));
  // Un projet n'est lié que s'il appartient bien à l'utilisateur
  const myGoals = new Set((await prisma.goal.findMany({ where: { userId }, select: { id: true } })).map((g) => g.id));
  const ownProject = (id: string | null | undefined) => (id && myGoals.has(id) ? id : null);
  // État actuel du mois, lu une fois : une ligne renvoyée sans changement (enregistrement automatique) n'est pas réécrite
  const keyOf = (l: { group: string; category: string; subCategory?: string | null }) => `${l.group}|${l.category}|${l.subCategory ?? ""}`;
  const current = new Map((await prisma.monthEntry.findMany({ where: { userId, year, month } })).map((e) => [keyOf(e), e]));
  const datedOf = new Map<string, number>();
  for (const x of await prisma.dayEntry.findMany({ where: { userId, year, month }, select: { group: true, category: true, subCategory: true, amount: true } })) datedOf.set(keyOf(x), (datedOf.get(keyOf(x)) ?? 0) + x.amount);

  const results = [];
  for (const line of lines) {
    let transactionId: string | undefined;
    const catInfo = categoryFlags.get(`${line.group}:${line.category}`);
    const key = { userId, year, month, group: line.group, category: line.category, subCategory: line.subCategory ?? "" };

    // Montants datés (calendrier) : le total du mois ne peut pas descendre sous leur somme ; le reste est « sans date »
    const dated = Math.round((datedOf.get(keyOf(line)) ?? 0) * 100) / 100, existing = current.get(keyOf(line));
    if (line.amount === null) {
      if (!existing) continue;
      if (dated > 0) { await prisma.monthEntry.updateMany({ where: key, data: { amount: dated, undated: 0 } }); continue; }
      await prisma.monthEntry.deleteMany({ where: { ...key, transactionId: null } }); current.delete(keyOf(line));
      continue;
    }
    const amount = line.amount;
    if (amount < dated - 0.004) return NextResponse.json({ error: `${line.category} : le total du mois ne peut pas être inférieur aux montants datés (${dated.toLocaleString("fr-BE")} €).` }, { status: 400 });
    const undated = Math.round((amount - dated) * 100) / 100;

    // Catégorie marquée "Investissement" -> crée une transaction liée, UNE seule fois
    // (l'enregistrement automatique renvoie la ligne à chaque modification)
    if (catInfo?.isInvestment && line.investment && !existing?.transactionId) {
      const tx = await prisma.transaction.create({
        data: {
          userId, ...ownerData(auth.couple ? auth.actorId : undefined),
          date: new Date(year, month - 1, 1),
          ticker: line.investment.ticker.toUpperCase(),
          label: line.investment.label,
          quantity: line.investment.quantity,
          unitPrice: line.investment.unitPrice,
          currency: line.investment.currency ?? "EUR",
          amount,
          sector: line.investment.sector,
        },
      });
      transactionId = tx.id;
    }

    const projectId = ownProject(line.projectId), projectLineId = projectId ? line.projectLineId ?? null : null;
    if (existing && !transactionId && Math.abs(existing.amount - amount) < 0.005 && Math.abs((existing.undated ?? (dated ? NaN : amount)) - undated) < 0.005
      && (line.tags === undefined || line.tags.join("\n") === existing.tags.join("\n"))
      && (line.projectId === undefined || (existing.projectId === projectId && existing.projectLineId === projectLineId))) { results.push(existing); continue; }

    const entry = await prisma.monthEntry.upsert({
      where: {
        userId_year_month_group_category_subCategory: {
          userId,
          year,
          month,
          group: line.group,
          category: line.category,
          subCategory: line.subCategory ?? "",
        },
      },
      update: { amount, undated, ...(line.tags !== undefined ? { tags: line.tags } : {}), ...(transactionId ? { transactionId } : {}),
        ...(line.projectId !== undefined ? { projectId, projectLineId } : {}) },
      create: {
        userId,
        year,
        month,
        group: line.group,
        category: line.category,
        subCategory: line.subCategory ?? "",
        amount, undated,
        tags: line.tags ?? [],
        projectId, projectLineId,
        ...(transactionId ? { transactionId } : {}),
      },
    });
    current.set(keyOf(line), entry); results.push(entry);
  }

  return NextResponse.json({ count: results.length, entries: results });
}
export const POST = safeRoute("/api/entries POST", postHandler);
export const DELETE = safeRoute("/api/entries DELETE", deleteHandler);
export const GET = safeGet("/api/entries", getHandler);
