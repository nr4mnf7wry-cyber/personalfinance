"use client";
// Patrimoine › Synthèse : épargne totale (stock) détaillée — même définition que la Vue d'ensemble (lib/savings).
import { useMemo } from "react";
import Amount from "@/components/ui/Amount";
import InfoTip from "@/components/ui/InfoTip";
import { MONTH_LABELS } from "@/lib/budget/categories";
import { valueAt } from "@/lib/savings/savings";

export default function SavingsStock({ s }: { s: any }) {
  const d = useMemo(() => {
    const last = (s.balancesCapped as any[]).filter((b) => b.endBalance != null).sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month)).slice(-1)[0];
    if (!last) return null;
    const v = valueAt(s.transactions, s.instruments, s.histories, s.rates, new Date(Date.UTC(last.year, last.month, 0, 23, 59, 59)));
    return { ...last, cash: last.endBalance as number, ...v, total: v.investments != null && v.pension != null ? last.endBalance + v.investments + v.pension : null };
  }, [s]);
  if (!d) return null;
  const Row = ({ l, v, note }: { l: string; v: number | null; note?: string }) => <div className="flex justify-between gap-3 py-1.5"><dt>{l}{note && <span className="text-caption text-muted"> · {note}</span>}</dt><dd className="tabular-nums">{v == null ? "—" : <Amount value={v} />}</dd></div>;
  return (
    <section aria-label="Épargne totale" className="card p-5 text-sm">
      <h2 className="text-h3 mb-2">Épargne totale<InfoTip text="Calculée à partir de ce que vous détenez : liquidités (soldes de fin de mois) + investissements + épargne-pension, à leur valeur de marché. Jamais saisie à la main." /></h2>
      <dl className="divide-y divide-line">
        <Row l="Liquidités" v={d.cash} note={`fin ${MONTH_LABELS[d.month - 1].toLowerCase()} ${d.year}`} />
        <Row l="Investissements" v={d.investments} />
        <Row l="Épargne-pension" v={d.pension} />
        {d.lockedEmployer > 0 && <Row l="dont actions employeur bloquées" v={d.lockedEmployer} />}
        <div className="flex justify-between gap-3 py-1.5 font-semibold"><dt>Total</dt><dd className="tabular-nums">{d.total == null ? "—" : <Amount value={d.total} />}</dd></div>
      </dl>
      {d.missing.length > 0 && <p className="text-caption text-warning mt-1">Cours manquant : {d.missing.join(", ")}</p>}
    </section>
  );
}
