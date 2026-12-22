import { displayCategory } from "@/lib/budget/categoryNames";
import { MonthTotals, sum } from "@/lib/finance/aggregate";
import { num } from "@/lib/format";

export type Insight = { text: string; tone: "positive" | "negative" | "neutral" };

// Compare la moyenne du taux d'épargne sur les 3 derniers mois vs les 3 précédents
export function savingsRateTrendInsight(monthTotals: MonthTotals[]): Insight | null {
  // uniquement les mois dont l'épargne est connue (soldes renseignés)
  const known = monthTotals.filter((t) => t.savingsRate != null);
  if (known.length < 4) return null;
  const last3 = known.slice(-3);
  const prev3 = known.slice(-6, -3);
  if (prev3.length === 0) return null;

  const avgLast3 = sum(last3.map((t) => t.savingsRate as number)) / last3.length;
  const avgPrev3 = sum(prev3.map((t) => t.savingsRate as number)) / prev3.length;
  const delta = avgLast3 - avgPrev3;

  if (Math.abs(delta) < 1) {
    return { text: `Taux d'épargne stable autour de ${num(avgLast3, 0)} % sur les 3 derniers mois.`, tone: "neutral" };
  }
  return {
    text: `Taux d'épargne moyen de ${num(avgLast3, 0)} % sur les 3 derniers mois, ${delta > 0 ? "en hausse" : "en baisse"} de ${num(Math.abs(delta), 1)} pt vs le trimestre précédent.`,
    tone: delta > 0 ? "positive" : "negative",
  };
}

// Concentration des dépenses du mois : quelle part représente le plus gros poste
export function expenseConcentrationInsight(
  categoryAmounts: { category: string; amount: number }[],
  totalExpenses: number
): Insight | null {
  if (categoryAmounts.length === 0 || totalExpenses <= 0) return null;
  const sorted = [...categoryAmounts].sort((a, b) => b.amount - a.amount);
  const top = sorted[0];
  const share = (top.amount / totalExpenses) * 100;
  return {
    text: `${displayCategory(top.category)} représente ${num(share, 0)} % des dépenses de ce mois — le poste le plus significatif.`,
    tone: share > 40 ? "negative" : "neutral",
  };
}

// Nombre de mois consécutifs (les plus récents) avec un solde net positif
export function cashflowStreakInsight(monthTotals: MonthTotals[]): Insight | null {
  if (monthTotals.length === 0) return null;
  const reversed = [...monthTotals].reverse();
  const allPositive = reversed[0].net >= 0;
  let streak = 0;
  for (const t of reversed) {
    if (allPositive ? t.net >= 0 : t.net < 0) streak++;
    else break;
  }
  if (streak <= 1) return null;
  return allPositive
    ? { text: `${streak} mois consécutifs avec un flux de trésorerie positif.`, tone: "positive" }
    : { text: `${streak} mois consécutifs avec un flux de trésorerie négatif — à surveiller.`, tone: "negative" };
}
