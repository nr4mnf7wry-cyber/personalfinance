"use client";

import { useState } from "react";
import { EmployerConcentration } from "@/components/investments/AllocationPanel";
import { AcqBadge, LotStatusBadge } from "@/components/investments/LotBadges";
import SplitBar from "@/components/investments/SplitBar";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Dialog";
import { inputClass } from "@/components/ui/Field";
import InfoTip from "@/components/ui/InfoTip";
import { PrimaryKpi, KpiRow } from "@/components/ui/Kpi";
import { useToast } from "@/components/ui/Toast";
import type { EmployerLotView } from "@/lib/finance/employerEquity";
import { formatDate, formatNumber } from "@/lib/format";
import { rateOf } from "@/lib/fx/rates";
import type { EmployerPlan, Preferences } from "@/lib/hooks/usePreferences";
import { msg } from "@/lib/i18n/investments";

const fmtDate = (d: string) => formatDate(d.length === 10 ? d + "T12:00:00" : d);
const q = (n: number) => formatNumber(n, 4);

// Onglet « Actions de l'employeur » : ce que vous possédez déjà, ce que vous avez payé, ce que
// l'employeur vous a donné, et ce qui n'est pas encore à vous — chaque montant à sa place.
export default function EmployerEquityPanel({ snapshot: s, prefs, update, onAddLot }: { snapshot: any; prefs: Preferences; update: (p: Preferences) => void; onAddLot: () => void }) {
  const e = s.employer;
  const hasData = e.lots.length > 0;
  const lotsByStatus = (e.lots as EmployerLotView[]).filter((l) => l.status !== "sold").sort((a, b) => a.date.localeCompare(b.date));
  const plans = prefs.employerPlans ?? [];

  return (
    <div className="space-y-10">
      {!hasData ? (
        <div className="border-y border-line py-8">
          <p className="text-h3 text-ink">{msg("investments.employerEquityPanel.aucune_action_de_votre")}</p>
          <p className="text-small text-muted">Ajoutez un lot (achat via le plan, matching, actions gratuites ou RSU) depuis l'onglet Transactions : choisissez « Comment avez-vous obtenu ces actions ? ». Les lots déjà saisis comme achats peuvent être reclassés en les modifiant.</p>
          <Button className="mt-3" variant="primary" onClick={onAddLot}>{msg("investments.employerEquityPanel.ajouter_un_lot")}</Button>
        </div>
      ) : (
        <>
          <section aria-label={msg("investments.employerEquityPanel.valeur_des_actions_de")}>
            <PrimaryKpi label={msg("investments.employerEquityPanel.valeur_de_marche_des")} value={e.vestedValue}
              note={e.vestedValue == null ? "Cours manquant pour au moins un lot : complétez le prix dans l'onglet Positions." : e.lockedValue > 0 ? <>{msg("investments.debtsClient.dont")}<Amount value={e.lockedValue} digits={0} />{msg("investments.employerEquityPanel.encore_bloquees_comptees_dans")}</> : undefined} />
            <KpiRow items={[
              { label: msg("investments.employerEquityPanel.votre_argent_verse"), value: e.ownPaid, note: "achats et frais" },
              { label: msg("investments.employerEquityPanel.apport_de_l_employeur"), value: e.employerIncomplete ? null : e.employerContribution, note: e.employerIncomplete ? "valeur à l'acquisition à compléter" : "valeur à la réception" },
              { label: msg("investments.employerEquityPanel.gain_ou_perte_de"), value: e.marketGain, tone: e.marketGain != null ? (e.marketGain >= 0 ? undefined : "negative") : undefined, note: "depuis l'acquisition" },
              { label: msg("investments.employerEquityPanel.pas_encore_a_vous"), value: e.unvestedValue, note: e.unvestedUnpriced.length ? "cours manquant pour un lot" : "valeur indicative, hors patrimoine" + (s.includeUnvested ? " (incluse par votre choix)" : "") },
            ]} />
            <div className="mt-6">
              <SplitBar own={e.ownPaid} employer={e.employerContribution} reinvested={e.reinvested} gain={e.marketGain} marketValue={e.vestedValue} title={msg("investments.employerEquityPanel.d_ou_vient_la")} />
            </div>
            <EmployerConcentration s={s} valuedTotal={s.portfolio.marketValue} prefs={prefs} />
            <label className="mt-4 flex items-start gap-2 text-small">
              <input type="checkbox" className="mt-0.5" checked={!!prefs.includeUnvested} onChange={(ev) => update({ includeUnvested: ev.target.checked })} />
              <span>{msg("investments.employerEquityPanel.compter_les_actions_non")}<span className="text-muted">(désactivé par défaut ; l'indicateur l'indique alors clairement)</span></span>
            </label>
          </section>

          <section aria-labelledby="h-timeline">
            <h2 id="h-timeline" className="text-h2 text-ink">{msg("investments.employerEquityPanel.calendrier_acquisitions_et_fins")}</h2>
            {e.timeline.length === 0 ? <p className="text-small text-muted mt-2">{msg("investments.employerEquityPanel.aucune_echeance_a_venir")}</p> : (
              <ol className="mt-4 relative border-l border-line ml-2 space-y-4">
                {e.timeline.map((t: any) => (
                  <li key={`${t.kind}-${t.lotId}`} className="ml-4">
                    <span aria-hidden="true" className={`absolute -left-[5px] mt-1.5 w-2.5 h-2.5 rounded-full ${t.kind === "vesting" ? "bg-info" : "bg-warning"}`} />
                    <p className="text-small tabular-nums text-muted">{fmtDate(t.date)}</p>
                    <p className="text-body text-ink">{t.kind === "vesting" ? `${q(t.quantity)} action${t.quantity > 1 ? "s" : ""} ${t.name} deviennent les vôtres (vesting)` : `Fin de blocage : ${q(t.quantity)} action${t.quantity > 1 ? "s" : ""} ${t.name} deviennent disponibles`}</p>
                    {t.planName && <p className="text-caption text-muted">{t.planName}</p>}
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section aria-labelledby="h-lots">
            <h2 id="h-lots" className="text-h2 text-ink">{msg("investments.employerEquityPanel.lots")}</h2>
            <ul className="mt-3 space-y-2 md:space-y-0 md:divide-y md:divide-line md:border-y md:border-line">
              <li aria-hidden="true" className="hidden md:grid grid-cols-[2fr_0.8fr_1fr_1fr_1fr] gap-x-4 py-1.5 text-caption text-muted">
                <span>{msg("investments.positionsPanel.lot")}</span><span className="text-right">{msg("investments.positionsPanel.quantite")}</span><span className="text-right">{msg("investments.positionsPanel.votre_argent")}</span><span className="text-right">{msg("investments.positionsPanel.apport_employeur")}</span><span className="text-right">{msg("investments.positionsPanel.valeur")}</span>
              </li>
              {lotsByStatus.map((l) => {
                const qty = l.status === "unvested" || l.status === "forfeited" ? l.quantity : l.remaining;
                const share = l.quantity > 0 ? qty / l.quantity : 0;
                const r = rateOf(s.rates, l.currency);
                return (
                  <li key={l.id} className="rounded-lg border border-line md:border-0 md:rounded-none p-3 md:px-0 md:py-2.5 grid grid-cols-2 md:grid-cols-[2fr_0.8fr_1fr_1fr_1fr] gap-x-4 gap-y-1 text-small items-center">
                    <span className="col-span-2 md:col-span-1 min-w-0">
                      <span className="flex flex-wrap items-center gap-1.5"><span className="font-medium text-ink">{l.name}</span><AcqBadge type={l.acquisitionType} /><LotStatusBadge status={l.status} lockUntil={l.lockUntil} vestDate={l.date} /></span>
                      <span className="block text-caption text-muted">{fmtDate(l.date)}{l.planName ? ` · ${l.planName}` : ""}{l.grantDate ? ` · attribuées le ${fmtDate(l.grantDate)}` : ""}</span>
                    </span>
                    <span className="md:text-right tabular-nums"><span className="md:hidden text-caption text-muted">{msg("investments.positionsPanel.quantite_2")}</span>{q(qty)}</span>
                    <span className="text-right tabular-nums"><span className="md:hidden text-caption text-muted block">{msg("investments.positionsPanel.votre_argent")}</span><Amount value={l.own * share * r} /></span>
                    <span className="text-right tabular-nums text-employer"><span className="md:hidden text-caption text-muted block">{msg("investments.positionsPanel.apport_employeur")}</span>{l.employer == null ? (l.status === "unvested" ? <span className="text-muted">{msg("investments.positionsPanel.a_l_acquisition")}</span> : <span className="text-warning">{msg("investments.positionsPanel.a_completer")}</span>) : <Amount value={l.employer * share * r} />}</span>
                    <span className="text-right tabular-nums"><span className="md:hidden text-caption text-muted block">{l.status === "unvested" ? "Valeur indicative" : "Valeur actuelle"}</span>{l.status === "forfeited" ? <span className="text-muted">{msg("investments.employerEquityPanel.perdu")}</span> : l.currentValueEur == null ? <span className="text-muted">—</span> : <Amount value={l.currentValueEur} />}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}

      <PlansEditor plans={plans} onSave={(p) => update({ employerPlans: p })} />

    </div>
  );
}

const emptyPlan = (): EmployerPlan => ({ id: `p${Date.now().toString(36)}`, name: "", employer: "" });

function PlansEditor({ plans, onSave }: { plans: EmployerPlan[]; onSave: (p: EmployerPlan[]) => void }) {
  const [draft, setDraft] = useState<EmployerPlan | null>(null);
  const toast = useToast();
  const confirm = useConfirm();
  const save = () => {
    if (!draft || !draft.name.trim()) return;
    const clean: EmployerPlan = Object.fromEntries(Object.entries(draft).filter(([, v]) => v !== "" && v != null)) as EmployerPlan;
    onSave(plans.some((p) => p.id === draft.id) ? plans.map((p) => (p.id === draft.id ? clean : p)) : [...plans, clean]);
    setDraft(null); toast("Plan enregistré.");
  };
  return (
    <section aria-labelledby="h-plans">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="h-plans" className="text-h2 text-ink">{msg("investments.employerEquityPanel.plans_d_entreprise")}<InfoTip text={msg("investments.employerEquityPanel.references_de_vos_plans")} /></h2>
        {!draft && <Button variant="ghost" onClick={() => setDraft(emptyPlan())}>{msg("investments.employerEquityPanel.ajouter_un_plan")}</Button>}
      </div>
      {plans.length === 0 && !draft && <p className="text-small text-muted mt-2">{msg("investments.employerEquityPanel.aucun_plan_enregistre")}</p>}
      <ul className="mt-3 divide-y divide-line border-y border-line empty:hidden">
        {plans.map((p) => (
          <li key={p.id} className="py-2.5 flex flex-wrap items-start justify-between gap-2 text-small">
            <div className="min-w-0">
              <p className="font-medium text-ink">{p.name}{p.employer ? ` · ${p.employer}` : ""}</p>
              <p className="text-caption text-muted">{[p.administrator && `Administrateur : ${p.administrator}`, p.nextWindow && `Prochaine fenêtre : ${fmtDate(p.nextWindow)}`, p.matchingRatioPct != null && `Matching ${p.matchingRatioPct} %`].filter(Boolean).join(" · ") || "—"}</p>
              {p.notes && <p className="text-caption text-muted mt-0.5 break-words">{p.notes}</p>}
            </div>
            <span className="flex gap-1">
              <Button variant="ghost" onClick={() => setDraft({ ...p })}>{msg("investments.debtsClient.modifier")}</Button>
              <Button variant="ghost" onClick={async () => { if (await confirm({ title: `Supprimer le plan « ${p.name} » ?`, confirmLabel: "Supprimer", danger: true })) onSave(plans.filter((x) => x.id !== p.id)); }}>{msg("investments.debtsClient.supprimer")}</Button>
            </span>
          </li>
        ))}
      </ul>
      {draft && (
        <div className="card p-4 mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <label className="block"><span className="text-xs text-muted">{msg("investments.employerEquityPanel.nom_du_plan")}</span><input className={inputClass} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
          <label className="block"><span className="text-xs text-muted">{msg("investments.employerEquityPanel.employeur")}</span><input className={inputClass} value={draft.employer} onChange={(e) => setDraft({ ...draft, employer: e.target.value })} /></label>
          <label className="block"><span className="text-xs text-muted">{msg("investments.employerEquityPanel.administrateur_du_plan")}</span><input className={inputClass} value={draft.administrator ?? ""} placeholder={msg("investments.employerEquityPanel.ex_gestionnaire_du_plan")} onChange={(e) => setDraft({ ...draft, administrator: e.target.value })} /></label>
          <label className="block"><span className="text-xs text-muted">{msg("investments.employerEquityPanel.contact_service_telephone_adresse")}</span><input className={inputClass} value={draft.contact ?? ""} onChange={(e) => setDraft({ ...draft, contact: e.target.value })} /></label>
          <label className="block"><span className="text-xs text-muted">{msg("investments.employerEquityPanel.prochaine_fenetre_de_souscription")}</span><input type="date" className={inputClass} value={draft.nextWindow ?? ""} onChange={(e) => setDraft({ ...draft, nextWindow: e.target.value || undefined })} /></label>
          <label className="block"><span className="text-xs text-muted">{msg("investments.employerEquityPanel.matching_annonce")}</span><input inputMode="decimal" className={inputClass} value={draft.matchingRatioPct ?? ""} onChange={(e) => setDraft({ ...draft, matchingRatioPct: e.target.value === "" ? undefined : Number(e.target.value) })} /></label>
          <label className="block sm:col-span-2"><span className="text-xs text-muted">{msg("investments.employerEquityPanel.regles_de_vesting_et")}</span><textarea rows={2} className={inputClass} value={draft.notes ?? ""} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></label>
          <p className="text-small text-muted">{msg("investments.employerEquityPanel.jamais_d_identifiant_de")}</p>
          <div className="sm:col-span-2 flex gap-2"><Button variant="primary" onClick={save} disabled={!draft.name.trim()}>{msg("investments.estateClient.enregistrer")}</Button><Button onClick={() => setDraft(null)}>{msg("investments.debtsClient.annuler")}</Button></div>
        </div>
      )}
    </section>
  );
}
