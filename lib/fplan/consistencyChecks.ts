// Plan pluriannuel — contrôles avant d'enregistrer une version (pur, testé : tests/fplan/computePlan.test.ts).
//  error = bloque l'enregistrement (sauf confirmation explicite côté API) ; warning = affiché, n'empêche rien.
//  Codes : negative_capacity · capacity_unknown · missing_value · driver_missing · tax_missing · net_exceeds_gross ·
//  gross_without_net · project_uncovered · goal_not_feasible · reserve_below_min · phasing_mismatch · ref_changed.
import { formatEur } from "@/lib/format";
import type { PlanResult } from "@/lib/fplan/computePlan";
import { flagCode } from "@/lib/fplan/explain";
import { isMemo, isSalary } from "@/lib/fplan/reference";
import type { LineKey } from "@/lib/fplan/types";

export type Check = { level: "error" | "warning"; code: string; message: string; line?: LineKey; year?: number };

export function consistencyChecks(plan: PlanResult): Check[] {
  const out: Check[] = [];
  const leaves = Object.values(plan.lines).filter((r) => !r.isAggregate);
  for (const c of plan.capacity) {
    if (c.capacity == null) out.push({ level: "warning", code: "capacity_unknown", message: `Capacité d'épargne ${c.year} inconnue`, year: c.year });
    else if (c.capacity < 0) out.push({ level: "warning", code: "negative_capacity", message: `Capacité d'épargne négative en ${c.year} (${formatEur(c.capacity, 0)})`, year: c.year });
  }
  const drivers = new Set<string>();
  for (const r of leaves) for (const y of plan.years) {
    const cell = r.years[y]; if (!cell) continue;
    if (cell.value == null && !isMemo(r.line)) out.push({ level: "warning", code: "missing_value", message: `${r.line.label} ${y} : à compléter`, line: r.line.key, year: y });
    if (cell.refChanged) out.push({ level: "warning", code: "ref_changed", message: `${r.line.label} ${y} : référence modifiée depuis votre saisie`, line: r.line.key, year: y });
    for (const f of cell.explain.flags) if (flagCode(f) === "driver_missing") drivers.add(f);
    const ph = r.phasing[y];
    if (ph && cell.value != null && Math.round(ph.months.reduce((a, b) => a + b * 100, 0)) !== Math.round(cell.value * 100))
      out.push({ level: "error", code: "phasing_mismatch", message: `${r.line.label} ${y} : répartition mensuelle ≠ montant annuel`, line: r.line.key, year: y });
  }
  for (const d of Array.from(drivers).sort()) { const [, type, year] = d.split(":"); out.push({ level: "warning", code: "driver_missing", message: `Hypothèse à compléter : ${type} ${year}`, year: Number(year) || undefined }); }
  // Revenus : salaire net (après précompte et ONSS) compté ; brut en mémo seulement ; impôt de l'année présent
  const salaries = leaves.filter((r) => isSalary(r.line) && !isMemo(r.line));
  for (const g of leaves.filter((r) => isSalary(r.line) && isMemo(r.line))) {
    const netKey = g.line.key.replace(/:gross$/, ""); const net = plan.lines[netKey];
    if (!net) { out.push({ level: "error", code: "gross_without_net", message: `${g.line.label} : salaire net manquant (le brut n'est pas un revenu disponible)`, line: g.line.key }); continue; }
    for (const y of plan.years) {
      const gv = g.years[y]?.value, nv = net.years[y]?.value;
      if (gv != null && nv != null && nv > gv + 0.005) out.push({ level: "error", code: "net_exceeds_gross", message: `${net.line.label} ${y} : net supérieur au brut`, line: netKey, year: y });
    }
  }
  if (salaries.length) {
    const tax = leaves.filter((r) => r.line.source.kind === "tax");
    for (const y of plan.years) if (!tax.length || tax.every((t) => t.years[y]?.value == null))
      out.push({ level: "warning", code: "tax_missing", message: `Impôt ou remboursement ${y} inconnu (Fiscalité)`, year: y });
  }
  // Objectifs et projets
  for (const g of plan.goals) {
    const inp = plan.goalInputs.find((x) => x.id === g.id);
    if (!inp || (g.status !== "at_risk" && g.status !== "not_feasible")) continue;
    const project = inp.spendYear != null || inp.type === "project";
    out.push({ level: "warning", code: project ? "project_uncovered" : "goal_not_feasible",
      message: `${inp.name} : ${project ? "non couvert par l'allocation" : g.status === "at_risk" ? "à risque" : "non réalisable"}${g.gap ? ` (écart ${formatEur(g.gap, 0)})` : ""}`, year: inp.spendYear ?? inp.targetYear ?? undefined });
  }
  for (const a of plan.allocation.years) if (a.reserveTarget != null && a.reserveLevel != null && a.reserveLevel < a.reserveTarget - 0.5)
    out.push({ level: "warning", code: "reserve_below_min", message: `Réserve ${a.year} sous le minimum (${formatEur(a.reserveLevel, 0)} / ${formatEur(a.reserveTarget, 0)})`, year: a.year });
  return out;
}
