"use client";
// Le barème en images : chaque tranche, la part du revenu qui y tombe et l'impôt qui en sort.
import Amount from "@/components/ui/Amount";
import { formatNumber } from "@/lib/format";
import type { TaxResult } from "@/lib/tax/engine";

export default function TaxBrackets({ r }: { r: TaxResult }) {
  const val = (k: string) => r.params.find((p) => p.key === k)?.value ?? null; const ups = [1, 2, 3].map((i) => val(`ipp.bracket${i}.upper`)), rates = [1, 2, 3, 4].map((i) => val(`ipp.rate${i}`));
  if (ups.some((x) => x == null) || rates.some((x) => x == null)) return null;
  return (<>{r.persons.filter((p) => p.taxable > 0).map((p, k) => {
    const rows = rates.map((rate, i) => { const from = i ? ups[i - 1]! : 0, to = i < 3 ? ups[i]! : null; const part = Math.max(0, Math.min(p.taxable, to ?? Infinity) - from); return { rate: rate!, from, to, part, fill: to == null ? (part > 0 ? 1 : 0) : part / (to - from) }; });
    return (
      <section key={k} aria-label={`Barème${r.persons.length > 1 ? ` de ${p.label}` : ""}`}>
        <h3 className="text-h3 text-ink mb-2">{r.persons.length > 1 ? `Barème · ${p.label}` : "Barème"}</h3>
        <ol className="brackets">{rows.map((b) => (
          <li key={b.rate} className={b.part > 0 ? "" : "is-off"}>
            <strong>{formatNumber(b.rate)} %</strong>
            <span className="brackets-range">{b.to == null ? <>plus de {formatNumber(b.from)}</> : <>{formatNumber(b.from)} à {formatNumber(b.to)}</>}</span>
            <span className="brackets-bar" aria-hidden="true"><span style={{ width: `${b.fill * 100}%` }} /></span>
            <span className="brackets-tax">{b.part > 0 ? <Amount value={b.part * b.rate / 100} digits={0} /> : "—"}</span>
          </li>))}</ol>
      </section>);
  })}</>);
}
