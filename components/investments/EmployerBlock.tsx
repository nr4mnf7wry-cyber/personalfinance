"use client";
// Investissements › Synthèse : bloc compact « Actions employeur » (plus de page séparée).
// Plus-value = valeur actuelle de tous les lots − argent réellement payé ; % sur cet argent.
import Link from "next/link";
import { useMemo } from "react";
import { EmployerConcentration } from "@/components/investments/AllocationPanel";
import Amount from "@/components/ui/Amount";
import InfoTip from "@/components/ui/InfoTip";
import { employerOwnTotals, ownMoneyXirr } from "@/lib/finance/employerEquity";
import { buildLots, lotMethods } from "@/lib/finance/lots";
import { formatDate, num } from "@/lib/format";
import { rateOf } from "@/lib/fx/rates";
import type { Preferences } from "@/lib/hooks/usePreferences";

export function priceEurOf(s: any) {
  return (key: string) => { const it = (s.portfolio?.items ?? []).find((i: any) => i.key === key); return it?.price ? it.price.price * rateOf(s.rates, it.price.currency) : null; };
}

export default function EmployerBlock({ s, prefs }: { s: any; prefs: Preferences }) {
  const ids: Set<string> = useMemo(() => s.employer?.instrumentIds ?? new Set(), [s.employer]);
  const built = useMemo(() => buildLots(s.transactions, { methods: lotMethods(s.instruments) }), [s.transactions, s.instruments]);
  const t = useMemo(() => employerOwnTotals(built.lots, ids, priceEurOf(s), s.rates), [built, ids, s]);
  const x = useMemo(() => {
    if (ids.size !== 1) return null;
    const k = Array.from(ids)[0];
    return ownMoneyXirr(built.lots.filter((l) => l.key === k), built.sales.filter((v) => v.key === k), priceEurOf(s)(k), s.rates);
  }, [built, ids, s]);
  if (!ids.size || t.per.length === 0) return null;
  const next = (s.employer?.timeline ?? [])[0];
  const pct = t.pct == null ? null : `${t.pct >= 0 ? "+" : "−"}${num(Math.abs(t.pct * 100), 1)} %`;
  return (
    <section aria-label="Actions employeur" className="space-y-3 border-t border-line pt-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-h3">Actions employeur <InfoTip text="Plus-value = valeur actuelle de tous vos lots (achetés, matching, gratuits) − l'argent que vous avez réellement payé (prix payé + vos frais). Le % est calculé sur cet argent. Les lots non acquis ne sont pas comptés." /></h2>
        <Link href="/patrimoine/investissements?vue=positions&origine=employeur" className="text-small text-accent-strong hover:underline">Voir les lots</Link>
      </div>
      <dl className="grid grid-cols-1 min-[400px]:grid-cols-3 gap-4 text-sm">
        <div><dt className="text-caption text-muted">Valeur actuelle</dt><dd className="text-base font-semibold tabular-nums">{t.value == null ? "—" : <Amount value={t.value} digits={0} />}</dd></div>
        <div><dt className="text-caption text-muted">Investi par moi</dt><dd className="text-base font-semibold tabular-nums"><Amount value={t.ownPaid} digits={0} /></dd></div>
        <div><dt className="text-caption text-muted">Plus-value</dt>
          <dd className={`text-base font-semibold tabular-nums ${t.gain == null ? "" : t.gain >= 0 ? "text-positive" : "text-negative"}`}>
            {t.gain == null ? "—" : <>{t.gain >= 0 ? "+" : "−"}<Amount value={Math.abs(t.gain)} digits={0} /></>} {pct && <span className="text-small font-normal">({pct})</span>}
            {t.ownPaid === 0 && t.gain != null && <span className="block text-caption font-normal text-muted">Reçu gratuitement</span>}
          </dd></div>
      </dl>
      {x != null && <p className="text-caption text-muted">Rendement annualisé sur votre argent (XIRR) : {x >= 0 ? "+" : "−"}{num(Math.abs(x * 100), 1)} %</p>}
      {next && <p className="text-caption text-muted">{next.kind === "vesting" ? "Prochaine acquisition" : "Fin de blocage"} : {formatDate(next.date + "T12:00:00")} · {num(next.quantity, 0)} action{next.quantity > 1 ? "s" : ""}</p>}
      <EmployerConcentration s={s} valuedTotal={s.portfolio?.marketValue ?? null} prefs={prefs} />
    </section>
  );
}
