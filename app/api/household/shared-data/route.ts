import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import {
  foldCosts, SHARED_ACCOUNT_SELECT, SHARED_BALANCE_SELECT, SHARED_DEBT_SELECT, SHARED_ENTRY_SELECT, SHARED_ENTRY_WHERE_GROUP,
  SHARED_GOAL_SELECT, SHARED_PLAN_SELECT, SHARED_PLAN_VERSION_WHERE, SHARED_PRIVATE_SELECT, SHARED_TX_SELECT, sharedPlanSalary, TX_COST_SELECT,
} from "@/lib/server/householdShare";
import { safeGet } from "@/lib/server/readError";

// GET /api/household/shared-data
// Renvoie, pour chaque AUTRE membre du foyer, uniquement les modules qu'il/elle a
// explicitement rendus visibles (rien par défaut). Les données restent attribuées
// nommément à leur propriétaire — jamais fusionnées silencieusement avec les tiennes.
async function getHandler() {
  const auth = await requireUser({ personal: true }); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const me = await prisma.user.findUnique({ where: { id: userId }, include: { household: { select: { spaceUserId: true } } } });
  // Compte à deux : tout est déjà commun, rien à ajouter
  if (!me?.householdId || me.household?.spaceUserId) {
    return NextResponse.json({ members: [] });
  }

  const otherMembers = await prisma.user.findMany({
    where: { householdId: me.householdId, id: { not: userId } },
    select: { id: true, name: true, email: true, spaceId: true },
  });

  const result = [];
  for (const member of otherMembers) {
    const settings = await prisma.sharingSetting.findMany({ where: { userId: member.id } });
    const visible = new Set(settings.filter((s) => s.visible).map((s) => s.module));
    if (visible.size === 0) continue; // ce membre ne partage rien : on ne renvoie même pas son nom

    const data: Record<string, any> = {};

    // Listes blanches (lib/server/householdShare.ts) : jamais de salaire ni de donnée fiscale ou de paie
    const where = { userId: member.spaceId ?? member.id }; // données de son compte personnel actuel (après une séparation)
    if (visible.has("entries")) {
      data.entries = await prisma.monthEntry.findMany({ where: { ...where, group: SHARED_ENTRY_WHERE_GROUP }, select: SHARED_ENTRY_SELECT });
      data.balances = await prisma.monthBalance.findMany({ where, select: SHARED_BALANCE_SELECT });
    }
    if (visible.has("investments")) {
      const txs = await prisma.transaction.findMany({ where, select: { ...SHARED_TX_SELECT, ...TX_COST_SELECT } });
      data.transactions = txs.map(foldCosts);
    }
    if (visible.has("private_investments")) {
      data.privateInvestments = await prisma.privateInvestment.findMany({ where, select: SHARED_PRIVATE_SELECT });
    }
    if (visible.has("debts")) {
      data.debts = await prisma.debt.findMany({ where, select: SHARED_DEBT_SELECT });
    }
    if (visible.has("accounts")) {
      data.accounts = await prisma.bankAccount.findMany({ where, select: SHARED_ACCOUNT_SELECT });
    }
    if (visible.has("goals")) {
      data.goals = await prisma.goal.findMany({ where, select: SHARED_GOAL_SELECT });
    }
    if (visible.has("plan")) {
      // Salaire net planifié seulement (version active la plus récente) ; modèle ajouté après la génération du client Prisma
      const version = await (prisma as any).planVersion.findFirst({ where: { ...where, ...SHARED_PLAN_VERSION_WHERE }, orderBy: [{ baseYear: "desc" }, { createdAt: "desc" }], select: SHARED_PLAN_SELECT });
      data.plan = sharedPlanSalary(version);
    }

    result.push({
      id: member.id,
      name: member.name || member.email,
      sharedModules: Array.from(visible),
      data,
    });
  }

  return NextResponse.json({ members: result });
}

export const GET = safeGet("/api/household/shared-data", getHandler);
