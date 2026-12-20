"use client";
import { formatEur } from "@/lib/format";

import { useMemo } from "react";
import Link from "next/link";
import { Money } from "@/components/BlurToggle";
import InfoTip from "@/components/ui/InfoTip";
import { EmptyState } from "@/components/ui/States";
import { pensionContributionsByYear, HoldingValue, TYPE_LABEL, InstrumentType } from "@/lib/valuation";
import { pensionSavingsStatus, bestPensionRegime, deadline, getParam } from "@/lib/tax";
import type { Preferences } from "@/lib/usePreferences";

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
    return <EmptyState title="Aucun produit d'épargne-pension" hint="Dans l'onglet Positions, ouvrez un instrument et choisissez « Fonds d'épargne-pension » ou « Assurance épargne-pension ». Les versements seront alors suivis par année fiscale." />;
  }

  return (
    <div className="space-y-10">
      <section aria-labelledby="h-room">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h2 id="h-room" className="text-base font-semibold">Revenus {year} <span className="text-muted font-normal text-sm">(exercice d'imposition {year + 1})</span></h2>
          <div role="radiogroup" aria-label="Régime fiscal" className="inline-flex rounded-lg border border-gray-300 p-0.5 bg-surface text-sm">
            {(["30", "25"] as const).map((r) => (
              <button key={r} role="radio" aria-checked={regime === r} onClick={() => update({ pensionRegime: { ...(prefs.pensionRegime ?? {}), [String(year)]: r } })}
                className={`px-3 py-1.5 rounded-md ${regime === r ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>Régime {r} %</button>
            ))}
          </div>
        </div>
        {!status.ok ? (
          <p className="text-sm text-warning bg-warning-soft border border-warning-line rounded-lg px-4 py-3">{status.reason} Calcul impossible tant que le paramètre n'est pas disponible.</p>
        ) : (
          <div className="card p-5">
            <div className="grid grid-cols-1 min-[400px]:grid-cols-2 lg:grid-cols-4 gap-4">
              <div><p className="text-xs text-muted">Versé en {year}</p><p className="text-xl font-semibold tabular-nums"><Money value={status.contributed} /></p></div>
              <div><p className="text-xs text-muted">Plafond du régime</p><p className="text-xl font-semibold tabular-nums"><Money value={status.ceiling} /></p></div>
              <div><p className="text-xs text-muted">Marge restante</p><p className="text-xl font-semibold tabular-nums"><Money value={status.remaining} /></p></div>
              <div><p className="text-xs text-muted">Avantage fiscal estimé<InfoTip text="Réduction d'impôt = versements retenus (jusqu'au plafond) × taux du régime. Estimation : l'avantage réel dépend de votre situation (impôt dû, centimes additionnels communaux)." /></p><p className="text-xl font-semibold tabular-nums"><Money value={status.estimatedBenefit} /></p></div>
            </div>
            <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden mt-4" role="progressbar" aria-valuemin={0} aria-valuemax={status.ceiling} aria-valuenow={Math.min(status.contributed, status.ceiling)} aria-label="Versements par rapport au plafond">
              <div className="h-full bg-accent" style={{ width: `${Math.min((status.contributed / status.ceiling) * 100, 100)}%` }} />
            </div>
            {status.over > 0 && <p className="text-xs text-warning mt-2">Vous dépassez le plafond de <Money value={status.over} /> : ce montant ne donne pas droit à l'avantage fiscal.</p>}
            {best && best.regime !== regime && <p className="text-xs text-muted mt-2">Pour le montant versé, le régime {best.regime} % donnerait un avantage estimé de <Money value={best.regime === "30" ? best.a.estimatedBenefit : best.b.estimatedBenefit} />.</p>}
            {due && daysLeft != null && daysLeft >= 0 && status.remaining > 0 && (
              <p className={`text-sm mt-3 ${daysLeft <= 30 ? "text-warning" : "text-muted"}`}>Date limite de versement : {due.toLocaleDateString("fr-BE")} ({daysLeft} jour{daysLeft > 1 ? "s" : ""}).</p>
            )}
            <p className="text-xs text-muted mt-3">
              Paramètres {year} : {status.params.map((p) => `${p.label} — ${p.sourceLabel}, vérifié le ${p.checkedAt ? new Date(p.checkedAt).toLocaleDateString("fr-BE") : "—"}`).join(" ; ")}.{" "}
              {!status.verified && <strong>Certains paramètres sont à vérifier. </strong>}
              <Link href="/parametres/fiscalite" className="underline underline-offset-2">Voir tous les paramètres</Link>
            </p>
          </div>
        )}
      </section>

      <section aria-labelledby="h-hold">
        <h2 id="h-hold" className="text-base font-semibold mb-3">Contrats et fonds</h2>
        <ul className="card divide-y divide-line text-sm">
          {holdings.map((h) => {
            const i = s.instruments.find((x: any) => x.id === h.key);
            const res = h.valueEur != null && h.costEur != null ? h.valueEur - h.costEur : null;
            return (
              <li key={h.key} className="px-4 sm:px-5 py-3 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1 tabular-nums">
                <span className="col-span-2 sm:col-span-1"><span className="font-medium">{i?.name}</span><span className="block text-xs text-muted">{TYPE_LABEL[(i?.type ?? "unclassified") as InstrumentType]}</span></span>
                <span><span className="text-xs text-muted block">Capital investi</span>{h.costEur != null ? <Money value={h.costEur} /> : "—"}</span>
                <span><span className="text-xs text-muted block">Valeur{h.price ? ` au ${new Date(h.price.date).toLocaleDateString("fr-BE")}` : ""}</span>{h.valueEur != null ? <Money value={h.valueEur} /> : <span className="text-gray-400">indisponible</span>}{h.status === "stale" && <span className="text-xs text-warning"> · périmé</span>}</span>
                <span><span className="text-xs text-muted block">Résultat latent</span>{res == null ? "—" : <span className={res >= 0 ? "text-positive" : "text-negative"}>{res >= 0 ? "+" : "−"}<Money value={Math.abs(res)} /></span>}</span>
              </li>
            );
          })}
          {holdings.length === 0 && <li className="px-4 py-3 text-muted">Aucun versement encore enregistré.</li>}
        </ul>
        {Object.keys(byYear).length > 0 && (
          <p className="text-xs text-muted mt-3">Versements par année : {Object.entries(byYear).sort().reverse().map(([y, v], i) => <span key={y}>{i > 0 && " · "}{y} : <span className="money tabular-nums">{formatEur(v, 0)}</span></span>)}.</p>
        )}
        {advance.ok && <p className="text-xs text-muted mt-1">À 60 ans, une taxe anticipative de {advance.value} % est prélevée (source : {advance.param.sourceLabel}).</p>}
      </section>
    </div>
  );
}
