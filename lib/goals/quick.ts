// Ajout rapide d'un objectif (pur, testé) : nom, montant, échéance → corps de POST /api/goals ; null si incomplet
// (aucune valeur inventée : ni montant 0, ni date par défaut).
export type QuickKind = "spend" | "keep";
export function quickGoal(x: { name: string; amount: number | null; date: string; kind: QuickKind; priority: number }) {
  const name = x.name.trim();
  if (!name || x.amount == null || !(x.amount > 0) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(x.date)) return null;
  return { name, type: x.kind === "spend" ? "project" as const : "wealth" as const, targetMode: "fixed" as const, targetAmount: x.amount, targetDate: `${x.date}-01`,
    priority: x.priority, fundingSource: x.kind === "spend" ? "reste-libre" : "investissements", status: "funding" as const };
}
