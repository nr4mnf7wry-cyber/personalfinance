"use client";

import { useState } from "react";
import { Money } from "@/components/BlurToggle";
import Button from "@/components/ui/Button";
import InfoTip from "@/components/ui/InfoTip";
import { PrimaryKpi, KpiRow } from "@/components/ui/Kpi";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/Dialog";
import SplitBar from "@/components/investments/SplitBar";
import { AcqBadge, LotStatusBadge } from "@/components/investments/LotBadges";
import { EmployerConcentration } from "@/components/investments/AllocationPanel";
import type { EmployerPlan, Preferences } from "@/lib/usePreferences";
import type { EmployerLotView } from "@/lib/employerEquity";
import { rateOf } from "@/lib/rates";

const fmtDate = (d: string) => new Date(d.length === 10 ? d + "T12:00:00" : d).toLocaleDateString("fr-BE");
const q = (n: number) => n.toLocaleString("fr-BE", { maximumFractionDigits: 4 });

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
          <p className="text-h3 text-ink">Aucune action de votre employeur enregistrée</p>
          <p className="text-small text-muted mt-1 max-w-2xl">Ajoutez un lot (achat via le plan, matching, actions gratuites ou RSU) depuis l'onglet Transactions : choisissez « Comment avez-vous obtenu ces actions ? ». Les lots déjà saisis comme achats peuvent être reclassés en les modifiant.</p>
          <Button className="mt-3" variant="primary" onClick={onAddLot}>Ajouter un lot</Button>
        </div>
      ) : (
        <>
          <section aria-label="Valeur des actions de l'employeur">
            <PrimaryKpi label="Valeur de marché des actions acquises" value={e.vestedValue}
              note={e.vestedValue == null ? "Cours manquant pour au moins un lot : complétez le prix dans l'onglet Positions." : e.lockedValue > 0 ? <>dont <Money value={e.lockedValue} digits={0} /> encore bloquées (comptées dans votre patrimoine)</> : undefined} />
            <KpiRow items={[
              { label: "Votre argent versé", value: e.ownPaid, note: "achats et frais" },
              { label: "Apport de l'employeur reçu", value: e.employerIncomplete ? null : e.employerContribution, note: e.employerIncomplete ? "valeur à l'acquisition à compléter" : "valeur à la réception" },
              { label: "Gain ou perte de marché", value: e.marketGain, tone: e.marketGain != null ? (e.marketGain >= 0 ? undefined : "negative") : undefined, note: "depuis l'acquisition" },
              { label: "Pas encore à vous", value: e.unvestedValue, note: e.unvestedUnpriced.length ? "cours manquant pour un lot" : "valeur indicative, hors patrimoine" + (s.includeUnvested ? " (incluse par votre choix)" : "") },
            ]} />
            <div className="mt-6">
              <SplitBar own={e.ownPaid} employer={e.employerContribution} reinvested={e.reinvested} gain={e.marketGain} marketValue={e.vestedValue} title="D'où vient la valeur de vos actions de l'employeur ?" />
            </div>
            <EmployerConcentration s={s} valuedTotal={s.portfolio.marketValue} prefs={prefs} />
            <label className="mt-4 flex items-start gap-2 text-small">
              <input type="checkbox" className="mt-0.5" checked={!!prefs.includeUnvested} onChange={(ev) => update({ includeUnvested: ev.target.checked })} />
              <span>Compter les actions non acquises dans mon patrimoine net <span className="text-muted">(désactivé par défaut ; l'indicateur l'indique alors clairement)</span></span>
            </label>
          </section>

          <section aria-labelledby="h-timeline">
            <h2 id="h-timeline" className="text-h2 text-ink">Calendrier : acquisitions et fins de blocage</h2>
            {e.timeline.length === 0 ? <p className="text-small text-muted mt-2">Aucune échéance à venir.</p> : (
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
            <h2 id="h-lots" className="text-h2 text-ink">Lots</h2>
            <ul className="mt-3 space-y-2 md:space-y-0 md:divide-y md:divide-line md:border-y md:border-line">
              <li aria-hidden="true" className="hidden md:grid grid-cols-[2fr_0.8fr_1fr_1fr_1fr] gap-x-4 py-1.5 text-caption text-muted">
                <span>Lot</span><span className="text-right">Quantité</span><span className="text-right">Votre argent</span><span className="text-right">Apport employeur</span><span className="text-right">Valeur</span>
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
                    <span className="md:text-right tabular-nums"><span className="md:hidden text-caption text-muted">Quantité </span>{q(qty)}</span>
                    <span className="text-right tabular-nums"><span className="md:hidden text-caption text-muted block">Votre argent</span><Money value={l.own * share * r} /></span>
                    <span className="text-right tabular-nums text-employer"><span className="md:hidden text-caption text-muted block">Apport employeur</span>{l.employer == null ? (l.status === "unvested" ? <span className="text-muted">à l'acquisition</span> : <span className="text-warning">à compléter</span>) : <Money value={l.employer * share * r} />}</span>
                    <span className="text-right tabular-nums"><span className="md:hidden text-caption text-muted block">{l.status === "unvested" ? "Valeur indicative" : "Valeur actuelle"}</span>{l.status === "forfeited" ? <span className="text-muted">perdu</span> : l.currentValueEur == null ? <span className="text-muted">—</span> : <Money value={l.currentValueEur} />}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}

      <PlansEditor plans={plans} onSave={(p) => update({ employerPlans: p })} />

      <section aria-labelledby="h-explain" className="max-w-3xl">
        <h2 id="h-explain" className="text-h2 text-ink">Comprendre</h2>
        <dl className="mt-3 space-y-3 text-small">
          <div><dt className="font-medium text-ink">Matching</dt><dd className="text-muted">Votre employeur vous offre des actions en proportion de celles que vous achetez via le plan (par exemple 1 offerte pour 2 achetées).</dd></div>
          <div><dt className="font-medium text-ink">Vesting (acquisition définitive)</dt><dd className="text-muted">Des actions promises (RSU/PSU) ne vous appartiennent qu'à une date donnée, souvent si vous êtes toujours dans l'entreprise. Avant, elles sont « non acquises » et ne comptent pas dans votre patrimoine.</dd></div>
          <div><dt className="font-medium text-ink">Période de blocage</dt><dd className="text-muted">Les actions sont à vous mais vous ne pouvez pas les vendre avant une date. Elles comptent dans votre patrimoine, avec la mention « Bloqué jusqu'au … ».</dd></div>
          <div><dt className="font-medium text-ink">Pourquoi ce n'est pas votre épargne</dt><dd className="text-muted">Votre épargne mesure ce que vous mettez de côté avec vos revenus. Les actions offertes ne sortent pas de votre compte : elles augmentent votre patrimoine, mais sont affichées à part (« Actions reçues de l'employeur ») pour ne pas gonfler votre taux d'épargne.</dd></div>
          <div><dt className="font-medium text-ink">Deux rendements</dt><dd className="text-muted">Le rendement de votre capital (XIRR) ne compte que l'argent que vous avez payé : les actions offertes y apparaissent comme un gain. Le rendement des placements (TWR) part de la valeur à la réception : il ne mesure que l'évolution du cours ensuite.</dd></div>
        </dl>
      </section>
    </div>
  );
}

const emptyPlan = (): EmployerPlan => ({ id: `p${Date.now().toString(36)}`, name: "", employer: "" });

function PlansEditor({ plans, onSave }: { plans: EmployerPlan[]; onSave: (p: EmployerPlan[]) => void }) {
  const [draft, setDraft] = useState<EmployerPlan | null>(null);
  const toast = useToast();
  const confirm = useConfirm();
  const input = "w-full text-sm border border-gray-300 rounded-lg px-2.5 py-1.5 bg-surface";
  const save = () => {
    if (!draft || !draft.name.trim()) return;
    const clean: EmployerPlan = Object.fromEntries(Object.entries(draft).filter(([, v]) => v !== "" && v != null)) as EmployerPlan;
    onSave(plans.some((p) => p.id === draft.id) ? plans.map((p) => (p.id === draft.id ? clean : p)) : [...plans, clean]);
    setDraft(null); toast("Plan enregistré.");
  };
  return (
    <section aria-labelledby="h-plans">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="h-plans" className="text-h2 text-ink">Plans d'entreprise<InfoTip text="Références de vos plans : administrateur, contact, prochaine fenêtre de souscription, ratio de matching et règles en cas de départ ou de décès. Jamais d'identifiant ni de mot de passe." /></h2>
        {!draft && <Button variant="ghost" onClick={() => setDraft(emptyPlan())}>+ Ajouter un plan</Button>}
      </div>
      {plans.length === 0 && !draft && <p className="text-small text-muted mt-2">Aucun plan enregistré.</p>}
      <ul className="mt-3 divide-y divide-line border-y border-line empty:hidden">
        {plans.map((p) => (
          <li key={p.id} className="py-2.5 flex flex-wrap items-start justify-between gap-2 text-small">
            <div className="min-w-0">
              <p className="font-medium text-ink">{p.name}{p.employer ? ` · ${p.employer}` : ""}</p>
              <p className="text-caption text-muted">{[p.administrator && `Administrateur : ${p.administrator}`, p.nextWindow && `Prochaine fenêtre : ${fmtDate(p.nextWindow)}`, p.matchingRatioPct != null && `Matching ${p.matchingRatioPct} %`].filter(Boolean).join(" · ") || "—"}</p>
              {p.notes && <p className="text-caption text-muted mt-0.5 break-words">{p.notes}</p>}
            </div>
            <span className="flex gap-1">
              <Button variant="ghost" onClick={() => setDraft({ ...p })}>Modifier</Button>
              <Button variant="ghost" onClick={async () => { if (await confirm({ title: `Supprimer le plan « ${p.name} » ?`, confirmLabel: "Supprimer", danger: true })) onSave(plans.filter((x) => x.id !== p.id)); }}>Supprimer</Button>
            </span>
          </li>
        ))}
      </ul>
      {draft && (
        <div className="card p-4 mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <label className="block"><span className="text-xs text-muted">Nom du plan</span><input className={input} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
          <label className="block"><span className="text-xs text-muted">Employeur</span><input className={input} value={draft.employer} onChange={(e) => setDraft({ ...draft, employer: e.target.value })} /></label>
          <label className="block"><span className="text-xs text-muted">Administrateur du plan</span><input className={input} value={draft.administrator ?? ""} placeholder="ex. gestionnaire du plan" onChange={(e) => setDraft({ ...draft, administrator: e.target.value })} /></label>
          <label className="block"><span className="text-xs text-muted">Contact (service, téléphone, adresse e-mail)</span><input className={input} value={draft.contact ?? ""} onChange={(e) => setDraft({ ...draft, contact: e.target.value })} /></label>
          <label className="block"><span className="text-xs text-muted">Prochaine fenêtre de souscription</span><input type="date" className={input} value={draft.nextWindow ?? ""} onChange={(e) => setDraft({ ...draft, nextWindow: e.target.value || undefined })} /></label>
          <label className="block"><span className="text-xs text-muted">Matching annoncé (%)</span><input inputMode="decimal" className={input} value={draft.matchingRatioPct ?? ""} onChange={(e) => setDraft({ ...draft, matchingRatioPct: e.target.value === "" ? undefined : Number(e.target.value) })} /></label>
          <label className="block sm:col-span-2"><span className="text-xs text-muted">Règles de vesting et de perte (départ, décès)</span><textarea rows={2} className={input} value={draft.notes ?? ""} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></label>
          <p className="sm:col-span-2 text-caption text-muted">Jamais d'identifiant, de mot de passe ou de numéro de compte.</p>
          <div className="sm:col-span-2 flex gap-2"><Button variant="primary" onClick={save} disabled={!draft.name.trim()}>Enregistrer</Button><Button onClick={() => setDraft(null)}>Annuler</Button></div>
        </div>
      )}
    </section>
  );
}
