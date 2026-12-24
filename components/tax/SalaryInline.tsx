"use client";
// Ligne discrète sous un revenu salarié de la Saisie : brut du mois (prérempli depuis le mois précédent),
// mois particulier, puis « Précompte estimé · ONSS » (détail dans Fiscalité › Salaire).
import Link from "next/link";
import { useMemo } from "react";
import { formatEur } from "@/lib/format";
import type { TaxParam } from "@/lib/tax/params";
import { estimateLine, KIND_LABEL, lineId, SALARY_KINDS, type Ledger, type SalaryKind } from "@/lib/tax/salary";

export default function SalaryInline({ ledger, update, encryption, year, month, person, net, params, label }: {
  ledger: Ledger; update: (l: Ledger) => void; encryption: boolean; year: number; month: number; person: number; net: number | null; params: TaxParam[]; label: string;
}) {
  const id = lineId(month, person);
  const line = ledger.lines.find((l) => l.id === id) ?? null;
  const prev = useMemo(() => [...ledger.lines].filter((l) => l.person === person && l.month < month && l.gross != null && l.kind === "normal").sort((a, b) => b.month - a.month)[0] ?? null, [ledger, person, month]);
  const est = useMemo(() => (line ? estimateLine({ ...line, net }, params, year) : null), [line, net, params, year]);
  if (!encryption) return <p className="text-caption text-muted px-1">Brut et précompte : chiffrement non configuré (voir Paramètres › Fiscalité).</p>;
  function put(patch: Partial<NonNullable<typeof line>>) {
    const base = line ?? { id, month, person, kind: "normal" as SalaryKind, gross: null, net, benefitsInKind: null, payslip: null, useEstimate: false };
    const next = { ...base, ...patch, net };
    update({ ...ledger, lines: [...ledger.lines.filter((l) => l.id !== id), next] });
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 pt-1 text-caption text-muted">
      <label className="flex items-center gap-1">Brut
        <input type="number" inputMode="decimal" step="0.01" aria-label={`Brut mensuel — ${label}`} value={line?.gross ?? ""} placeholder="—"
          onChange={(e) => put({ gross: e.target.value === "" ? null : Number(e.target.value) })}
          className="no-spinner w-24 rounded border border-line bg-surface px-1.5 py-0.5 text-right tabular-nums text-ink" /> €</label>
      {line?.gross == null && prev && <button type="button" onClick={() => put({ gross: prev.gross })} className="underline underline-offset-2 hover:text-ink">Reprendre <span className="money">{formatEur(prev.gross!, 0)}</span> ?</button>}
      <label className="flex items-center gap-1"><span className="sr-only">Mois particulier</span>
        <select value={line?.kind ?? "normal"} onChange={(e) => put({ kind: e.target.value as SalaryKind })} className="rounded border border-line bg-surface px-1 py-0.5">
          {SALARY_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></label>
      {est && line?.gross != null && (est.withholding != null || est.onss != null) && (
        <Link href="/parametres/profil-fiscal#salaire" className="tabular-nums hover:text-ink" title="Détail et rapprochement dans Fiscalité › Salaire">
          Précompte estimé : {est.withholding == null ? "—" : <span className="money">{formatEur(est.withholding, 0)}</span>} · ONSS : {est.onss == null ? "à vérifier" : <span className="money">{formatEur(est.onss, 0)}</span>}{est.unexplained ? " · écart à vérifier" : ""}
        </Link>
      )}
    </div>
  );
}
