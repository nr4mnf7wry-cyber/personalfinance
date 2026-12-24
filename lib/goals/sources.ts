// Sources d'un objectif et répartition — le montant actuel est TOUJOURS calculé, jamais saisi (pur, testé).
//  Source = compte (solde de fin de mois), position (valeur de marché), épargne-pension, ou épargne totale
//  (liquidités + placements). Une source partagée par plusieurs objectifs est répartie :
//   • par priorité (cascade) : l'objectif le plus prioritaire prend jusqu'à sa cible, le suivant le reste ;
//   • ou en parts fixes (%) choisies par objectif.
//  + versements marqués « payés » (Plan > Ce mois) APRÈS la date de valeur de la source (sinon ils y sont déjà).
//  Valeur de source inconnue → montant inconnu + raison (jamais 0 par défaut).
export type SourceKind = "account" | "position" | "pension" | "savings";
export type GoalSource = { kind: SourceKind; ref?: string | null; pct?: number | null };
export type SourceValue = { key: string; label: string; value: number | null; asOf: string | null; reason?: string };
export type AllocGoal = { id: string; name: string; priority: number; target: number | null; createdAt?: string; sources: GoalSource[];
  contributions: { year: number; month: number; amount: number; source: string }[] };
export type Part = { key: string; label: string; sourceValue: number | null; amount: number | null; pct: number | null; rank: number | null; asOf: string | null };
export type Allocation = { current: number | null; fromSources: number | null; contributionsAfter: number; parts: Part[]; reasons: string[] };

export const SOURCE_KIND_LABEL: Record<SourceKind, string> = { account: "Compte", position: "Placement", pension: "Épargne-pension", savings: "Épargne totale" };
export const sourceKey = (s: GoalSource) => `${s.kind}:${s.ref ?? ""}`;
const r2 = (x: number) => Math.round(x * 100) / 100;
const monthIndex = (iso: string) => { const [y, m] = iso.split("-").map(Number); return y * 12 + m - 1; };

export function allocateGoals(goals: AllocGoal[], values: Map<string, SourceValue>, mode: "priority" | "fixed"): Map<string, Allocation> {
  const out = new Map<string, Allocation>();
  const order = [...goals].sort((a, b) => a.priority - b.priority || (a.createdAt ?? "").localeCompare(b.createdAt ?? "") || a.id.localeCompare(b.id));
  const left = new Map<string, number>();
  const rank = new Map<string, number>();
  for (const [k, v] of values) if (v.value != null) left.set(k, v.value);
  // contrôle des parts fixes : la somme des % d'une source ne doit pas dépasser 100
  const pctSum = new Map<string, number>();
  if (mode === "fixed") for (const g of goals) for (const s of g.sources) pctSum.set(sourceKey(s), (pctSum.get(sourceKey(s)) ?? 0) + (s.pct ?? 0));

  for (const g of order) {
    const reasons: string[] = []; const parts: Part[] = []; let sum: number | null = 0;
    const after = (asOf: string | null) => (asOf == null ? 0 : r2(g.contributions.filter((c) => c.year * 12 + c.month - 1 > monthIndex(asOf)).reduce((a, c) => a + c.amount, 0)));
    // versements payés après la date de valeur : calculés d'abord, car ils réduisent ce que l'objectif
    // doit encore prendre à la source (sinon il dépasse sa cible et prive les objectifs suivants)
    let latestAsOf: string | null = null;
    for (const s of g.sources) { const v = values.get(sourceKey(s)); if (v && v.value != null && v.asOf && (!latestAsOf || v.asOf > latestAsOf)) latestAsOf = v.asOf; }
    const contributionsAfter = after(latestAsOf);
    for (const s of g.sources) {
      const k = sourceKey(s); const v = values.get(k);
      const r = (rank.get(k) ?? 0) + 1; rank.set(k, r);
      if (!v || v.value == null) { reasons.push(v?.reason ?? `Source indisponible : ${v?.label ?? k}`); parts.push({ key: k, label: v?.label ?? k, sourceValue: null, amount: null, pct: s.pct ?? null, rank: r, asOf: v?.asOf ?? null }); sum = null; continue; }
      let amount: number;
      if (mode === "fixed") {
        if (s.pct == null) { reasons.push(`Part (%) à indiquer pour ${v.label}`); parts.push({ key: k, label: v.label, sourceValue: v.value, amount: null, pct: null, rank: null, asOf: v.asOf }); sum = null; continue; }
        amount = r2(v.value * s.pct / 100);
        if ((pctSum.get(k) ?? 0) > 100.0001) reasons.push(`Les parts de ${v.label} dépassent 100 %`);
      } else {
        const have = sum ?? 0;
        const need = g.target == null ? Infinity : Math.max(0, g.target - have - contributionsAfter);
        amount = r2(Math.max(0, Math.min(need, left.get(k) ?? 0)));
        left.set(k, r2((left.get(k) ?? 0) - amount));
      }
      parts.push({ key: k, label: v.label, sourceValue: v.value, amount, pct: mode === "fixed" ? s.pct ?? null : null, rank: mode === "priority" ? r : null, asOf: v.asOf });
      if (sum != null) sum = r2(sum + amount);
    }
    if (!g.sources.length) reasons.push("Aucune source liée");
    out.set(g.id, { current: sum == null || !g.sources.length ? null : r2(sum + contributionsAfter), fromSources: sum, contributionsAfter, parts, reasons });
  }
  return out;
}
