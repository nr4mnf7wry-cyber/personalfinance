// Identifiants étrangers reçus d'un client (compte, projet, ligne de projet, charge fixe, dette) :
// vérifiés contre le propriétaire AVANT écriture, comme projectId. Renvoie le message 404 ou null.
import { prisma } from "@/lib/prisma";

export type ForeignIds = {
  projectId?: string | null; projectLineId?: string | null; accountId?: string | null;
  fixedCostId?: string | null; debtId?: string | null;
};

export async function foreignIdProblem(userId: string, ids: ForeignIds): Promise<string | null> {
  if (ids.projectId && !(await prisma.goal.findFirst({ where: { id: ids.projectId, userId } }))) return "Projet introuvable";
  if (ids.projectLineId) {
    // ligne de sous-budget : doit appartenir au projet indiqué (ou, à défaut, à un projet de l'utilisateur)
    const where = ids.projectId ? { id: ids.projectLineId, goalId: ids.projectId, goal: { userId } } : { id: ids.projectLineId, goal: { userId } };
    if (!(await prisma.goalLine.findFirst({ where }))) return "Ligne de projet introuvable";
  }
  if (ids.accountId && !(await prisma.bankAccount.findFirst({ where: { id: ids.accountId, userId } }))) return "Compte introuvable";
  if (ids.fixedCostId && !(await prisma.fixedCost.findFirst({ where: { id: ids.fixedCostId, userId } }))) return "Charge fixe introuvable";
  if (ids.debtId && !(await prisma.debt.findFirst({ where: { id: ids.debtId, userId } }))) return "Dette introuvable";
  return null;
}
