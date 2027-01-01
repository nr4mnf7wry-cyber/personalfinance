// Charge les paramètres fiscaux depuis les scripts SQL (source unique) pour les tests.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { TaxParam } from "@/lib/tax/params";

function parseTuple(t: string): (string | number | null)[] {
  const out: (string | number | null)[] = []; let i = 0;
  while (i < t.length) {
    while (t[i] === " " || t[i] === ",") i++;
    if (i >= t.length) break;
    if (t[i] === "'") {
      let s = ""; i++;
      while (i < t.length) { if (t[i] === "'" && t[i + 1] === "'") { s += "'"; i += 2; } else if (t[i] === "'") { i++; break; } else s += t[i++]; }
      out.push(s);
    } else { let s = ""; while (i < t.length && t[i] !== ",") s += t[i++]; s = s.trim(); out.push(s === "NULL" ? null : Number(s)); }
  }
  return out;
}

/** `salary` : avec les paramètres du brut au net (07), ajoutés après l'enregistrement des résultats de référence. */
export function loadTaxParams(salary = false): TaxParam[] {
  const list: TaxParam[] = [];
  for (const f of ["02_tax_parameters.sql", "03_tax_sheet_parameters.sql", "05_audit_parameters.sql", "06_cgt_parameters.sql", ...(salary ? ["07_salary_parameters.sql"] : [])]) {
    const sql = readFileSync(join(process.cwd(), "prisma", "data", f), "utf8");
    const header = sql.match(/INSERT INTO "TaxParameter" \(([^)]*)\)/)![1].split(",").map((c) => c.replace(/"/g, "").trim());
    for (const line of sql.split("\n")) {
      const m = line.match(/^\((.*)\),?$/); if (!m) continue;
      const vals = parseTuple(m[1]); const o: any = {};
      header.forEach((h, k) => { o[h] = vals[k]; });
      list.push({ key: o.key, incomeYear: o.incomeYear, region: o.region ?? "", value: o.value, unit: o.unit, label: o.label, sourceLabel: o.sourceLabel, sourceUrl: o.sourceUrl, checkedAt: o.checkedAt, status: o.status, note: o.note, municipality: o.municipality ?? "" } as any);
    }
  }
  return list;
}
