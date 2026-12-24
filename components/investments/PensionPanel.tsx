"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Note } from "@/components/help/Help";
import Amount from "@/components/ui/Amount";
import InfoTip from "@/components/ui/InfoTip";
import { EmptyState } from "@/components/ui/States";
import { pensionContributionsByYear, HoldingValue, TYPE_LABEL, InstrumentType } from "@/lib/finance/valuation";
import { formatDate, formatEur } from "@/lib/format";
import type { Preferences } from "@/lib/hooks/usePreferences";
import { msg } from "@/lib/i18n/investments";
import { pensionSavingsStatus, bestPensionRegime, deadline, getParam } from "@/lib/tax/params";

export default function PensionPanel({ snapshot: s, items, prefs, update }: { snapshot: any; items: HoldingValue[]; prefs: Preferences; update: (p: Preferences) => void }) {
  const year = new Date().getFullYear();
  const pensionIds = useMemo(() => new Set<string>(s.instruments.filter((i: any) => i.isPensionSavings).map((i: any) => i.id)), [s.instruments]);
  const byYear = useMemo(() => pensionContributionsByYear(s.transactions, pensionIds), [s.transactions, pensionIds]);
  const contributed = byYear[year] ?? 0;
  const regime = prefs.pensionRegime?.[String(year)] ?? "30";
  const status = pensionSavingsStatus(s.taxParams, year, contributed, regime);
  const best = bestPensionRegime(s.taxParams, year, contributed);
  const due = deadline(s.taxParams, "pension.deadline_mmdd", year);
  const daysLeft = due ? Math.ceil((due.getTime() - Date.now()) / 86_400_000) : null;
  const advance = getParam(s.taxParams, "pension.advance_tax_rate", year);
  const holdings = items.filter((i) => pensionIds.has(i.key));

  if (pensionIds.size === 0) {
    return <EmptyState title={msg("investments.pensionPanel.aucun_produit_d_epargne")} hint={msg("investments.pensionPanel.dans_l_onglet_positions")} />;
  }

  return (
    <div className="space-y-10">
      <section aria-labelledby="h-room">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h2 id="h-room" className="text-base font-semibold">Revenus {year} <span className="text-muted font-normal text-sm">(exercice d'imposition {year + 1})</span></h2>
          <div role="radiogroup" aria-label={msg("investments.pensionPanel.regime_fiscal")} className="inline-flex rounded-lg border border-gray-300 p-0.5 bg-surface text-sm">
            {(["30", "25"] as const).map((r) => (
              <button key={r} role="radio" aria-checked={regime === r} onClick={() => update({ pensionRegime: { ...(prefs.pensionRegime ?? {}), [String(year)]: r } })}
                className={`px-3 py-1.5 rounded-md ${regime === r ? "bg-ink text-surface" : "text-muted hover:text-ink"}`}>Régime {r} %</button>
            ))}
          </div>
        </div>
        {!status.ok ? (
          <p className="text-sm text-warning bg-warning-soft border border-warning-line rounded-lg px-4 py-3">{status.reason} Calcul impossible tant que le paramètre n'est pas disponible.</p>
        ) : (
          <div className="card p-5">
            <div className="grid grid-cols-1 min-[400px]:grid-cols-2 lg:grid-cols-4 gap-4">
              <div><p className="text-xs text-muted">Versé en {year}</p><p className="text-xl font-semibold tabular-nums"><Amount value={status.contributed} /></p></div>
              <div><p className="text-xs text-muted">{msg("investments.pensionPanel.plafond_du_regime")}</p><p className="text-xl font-semibold tabular-nums"><Amount value={status.ceiling} /></p></div>
              <div><p className="text-xs text-muted">{msg("investments.pensionPanel.marge_restante")}</p><p className="text-xl font-semibold tabular-nums"><Amount value={status.remaining} /></p></div>
              <div><p className="text-xs text-muted">{msg("investments.pensionPanel.avantage_fiscal_estime")}<InfoTip text={msg("investments.pensionPanel.reduction_d_impot_versements")} /></p><p className="text-xl font-semibold tabular-nums"><Amount value={status.estimatedBenefit} /></p></div>
            </div>
            <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden mt-4" role="progressbar" aria-valuemin={0} aria-valuemax={status.ceiling} aria-valuenow={Math.min(status.contributed, status.ceiling)} aria-label={msg("investments.pensionPanel.versements_par_rapport_au")}>
              <div className="h-full bg-accent" style={{ width: `${Math.min((status.contributed / status.ceiling) * 100, 100)}%` }} />
            </div>
            {status.over > 0 && <p className="text-xs text-warning mt-2">{msg("investments.pensionPanel.vous_depassez_le_plafond")}<Amount value={status.over} /> : ce montant ne donne pas droit à l'avantage fiscal.</p>}
            {best && best.regime !== regime && <p className="text-xs text-muted mt-2">Pour le montant versé, le régime {best.regime} % donnerait un avantage estimé de <Amount value={best.regime === "30" ? best.a.estimatedBenefit : best.b.estimatedBenefit} />.</p>}
            {due && daysLeft != null && daysLeft >= 0 && status.remaining > 0 && (
              <p className={`text-sm mt-3 ${daysLeft <= 30 ? "text-warning" : "text-muted"}`}>Date limite de versement : {formatDate(due)} ({daysLeft} jour{daysLeft > 1 ? "s" : ""}).</p>
            )}
            <p className="text-xs text-muted mt-3">
              Paramètres {year} : {status.params.map((p) => `${p.label} — ${p.sourceLabel}, vérifié le ${p.checkedAt ? formatDate(p.checkedAt) : "—"}`).join(" ; ")}.{" "}
              {!status.verified && <strong>{msg("investments.pensionPanel.certains_parametres_sont_a")}</strong>}
              <Link href="/parametres/fiscalite" className="underline underline-offset-2">{msg("investments.pensionPanel.voir_tous_les_parametres")}</Link>
            </p>
          </div>
        )}
      </section>

      <section aria-labelledby="h-hold">
        <h2 id="h-hold" className="text-base font-semibold mb-3">{msg("investments.pensionPanel.contrats_et_fonds")}</h2>
        <ul className="card divide-y divide-line text-sm">
          {holdings.map((h) => {
            const i = s.instruments.find((x: any) => x.id === h.key);
            const res = h.valueEur != null && h.costEur != null ? h.valueEur - h.costEur : null;
            return (
              <li key={h.key} className="px-4 sm:px-5 py-3 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1 tabular-nums">
                <span className="col-span-2 sm:col-span-1"><span className="font-medium">{i?.name}</span><span className="block text-xs text-muted">{TYPE_LABEL[(i?.type ?? "unclassified") as InstrumentType]}</span></span>
                <span><span className="text-xs text-muted block">{msg("investments.privateInvestments.capital_investi")}</span>{h.costEur != null ? <Amount value={h.costEur} /> : "—"}</span>
                <span><span className="text-xs text-muted block">Valeur{h.price ? ` au ${formatDate(h.price.date)}` : ""}</span>{h.valueEur != null ? <Amount value={h.valueEur} /> : <span className="text-gray-400">{msg("investments.positionsPanel.indisponible")}</span>}{h.status === "stale" && <span className="text-xs text-warning">{msg("investments.pensionPanel.perime")}</span>}</span>
                <span><span className="text-xs text-muted block">{msg("investments.positionsPanel.resultat_latent")}</span>{res == null ? "—" : <span className={res >= 0 ? "text-positive" : "text-negative"}>{res >= 0 ? "+" : "−"}<Amount value={Math.abs(res)} /></span>}</span>
              </li>
            );
          })}
          {holdings.length === 0 && <li className="px-4 py-3 text-muted">{msg("investments.pensionPanel.aucun_versement_encore_enregistre")}</li>}
        </ul>
        {Object.keys(byYear).length > 0 && (
          <p className="text-xs text-muted mt-3">Versements par année : {Object.entries(byYear).sort().reverse().map(([y, v], i) => <span key={y}>{i > 0 && " · "}{y} : <span className="money tabular-nums">{formatEur(v, 0)}</span></span>)}.</p>
        )}
        {advance.ok && <Note>À 60 ans, une taxe anticipative de {advance.value} % est prélevée (source : {advance.param.sourceLabel}).</Note>}
      </section>
    </div>
  );
}
