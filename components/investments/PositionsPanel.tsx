"use client";

import { useEffect, useMemo, useState } from "react";
import { priceEurOf } from "@/components/investments/EmployerBlock";
import { AcqBadge, LotStatusBadge } from "@/components/investments/LotBadges";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import { fieldBase, inputClass } from "@/components/ui/Field";
import Segmented from "@/components/ui/Segmented";
import { EmptyState } from "@/components/ui/States";
import StatusBadge, { statusFromValuation } from "@/components/ui/StatusBadge";
import { errorOf, sendJson } from "@/lib/api";
import { localToday } from "@/lib/dates";
import { lotReturn, ownMoneyReturn } from "@/lib/finance/employerEquity";
import { buildLots, lotMethods, type Lot } from "@/lib/finance/lots";
import { TYPE_LABEL, InstrumentType, HoldingValue } from "@/lib/finance/valuation";
import { num , formatDate, formatNumber } from "@/lib/format";
import { rateOf } from "@/lib/fx/rates";
import type { Instrument } from "@/lib/hooks/useInvestmentData";
import { msg } from "@/lib/i18n/investments";
import { TOB_CLASS_LABEL } from "@/lib/tax/investments";
const SOURCE_LABEL: Record<string, string> = { market: "Cours de marché", eodhd: "VNI (EODHD)", manual: "Saisie manuelle", statement: "Relevé" };

export default function PositionsPanel({ snapshot: s, thresholds }: { snapshot: any; thresholds: any }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [lotsOpen, setLotsOpen] = useState<string | null>(null);
  // Une ligne par titre, dépliable en lots (achats et actions reçues restent séparables)
  const allLots = useMemo(() => buildLots(s.transactions, { methods: lotMethods(s.instruments) }).lots, [s.transactions, s.instruments]);
  const employerIds: Set<string> = s.employer?.instrumentIds ?? new Set();
  const [origin, setOrigin] = useState<"all" | "bought" | "employer">("all");
  useEffect(() => { const o = new URLSearchParams(window.location.search).get("origine"); if (o === "employeur") setOrigin("employer"); else if (o === "achetees") setOrigin("bought"); }, []);
  const allItems: HoldingValue[] = s.portfolio.items;
  const items = allItems.filter((it) => origin === "all" || (origin === "employer") === employerIds.has(it.key));
  const pEur = priceEurOf(s);
  const inst = (id: string): Instrument | undefined => s.instruments.find((i: Instrument) => i.id === id);
  const pos = (key: string) => s.positions.find((p: any) => p.key === key);

  if (allItems.length === 0) return <EmptyState title={msg("investments.positionsPanel.aucune_position_detenue")} hint={msg("investments.positionsPanel.les_positions_apparaissent_apres")} />;

  return (
    <div className="space-y-6">
      {s.priceErrors?._global && <p role="status" className="text-xs text-muted">{s.priceErrors._global}</p>}
      {employerIds.size > 0 && <Segmented label="Origine" value={origin} onChange={setOrigin}
        items={[{ id: "all", label: "Toutes" }, { id: "bought", label: "Achetées" }, { id: "employer", label: "Employeur" }] as const} />}
      <ul className="space-y-3 lg:space-y-0 lg:card lg:divide-y lg:divide-line">
        <li className="hidden lg:grid grid-cols-[1.6fr_0.9fr_0.9fr_1.1fr_1fr_1fr] gap-4 px-5 py-2 text-xs text-muted" aria-hidden="true">
          <span>{msg("investments.positionsPanel.instrument")}</span><span className="text-right">{msg("investments.positionsPanel.quantite")}</span><span className="text-right">{msg("investments.patrimoineEnsemble.prix_d_acquisition")}</span><span>{msg("investments.positionsPanel.dernier_prix")}</span><span className="text-right">{msg("investments.positionsPanel.valeur_de_marche")}</span><span className="text-right">{msg("investments.positionsPanel.resultat_latent")}</span>
        </li>
        {items.map((it) => {
          const i = inst(it.key); const p = pos(it.key);
          // Actions de l'employeur : plus-value sur l'argent réellement payé (tous lots détenus inclus)
          const own = employerIds.has(it.key) ? ownMoneyReturn(allLots.filter((l) => l.key === it.key), pEur(it.key), s.rates) : null;
          const latent = own ? own.gain : it.valueEur != null && it.costEur != null ? it.valueEur - it.costEur : null;
          return (
            <li key={it.key} className="card lg:border-0 lg:shadow-none lg:rounded-none px-4 lg:px-5 py-3">
              <div className="grid grid-cols-2 lg:grid-cols-[1.6fr_0.9fr_0.9fr_1.1fr_1fr_1fr] gap-x-4 gap-y-1.5 items-center text-sm">
                <div className="col-span-2 lg:col-span-1 min-w-0">
                  <button onClick={() => setEditing(editing === it.key ? null : it.key)} className="font-medium text-ink hover:underline underline-offset-2 text-left truncate max-w-full" aria-expanded={editing === it.key}>
                    {i?.name ?? p?.ticker}
                  </button>
                  <p className="text-xs text-muted truncate">
                    {TYPE_LABEL[(i?.type ?? "unclassified") as InstrumentType]}{i?.isin ? ` · ${i.isin}` : i?.ticker ? ` · ${i.ticker}` : ""}{i?.isPensionSavings ? " · épargne-pension" : ""}
                  </p>
                </div>
                <span className="text-muted lg:text-ink lg:text-right tabular-nums">{i?.type === "pension_insurance" ? "—" : formatNumber(p?.quantity, 4)}<span className="lg:hidden">{msg("investments.positionsPanel.parts")}</span></span>
                <span className="text-right tabular-nums">{own ? (own.ownPaid == null ? "—" : <><Amount value={own.ownPaid} /><span className="block text-caption text-muted">payé par vous</span></>) : it.costEur != null ? <Amount value={it.costEur} /> : "—"}</span>
                <span className="col-span-2 lg:col-span-1 text-xs text-muted">
                  {it.price ? <>{formatNumber(it.price.price, 4)} {it.price.currency} · <span title={SOURCE_LABEL[it.price.source] ?? it.price.source}>{SOURCE_LABEL[it.price.source] ?? it.price.source}</span> </> : null}
                  <StatusBadge status={statusFromValuation(it.status, it.price?.source, i?.priceFrequency)} date={it.price?.date} className="ml-0.5" />
                </span>
                <span className="text-right font-medium tabular-nums">{it.valueEur != null ? <Amount value={it.valueEur} /> : <span className="text-gray-400 font-normal">{msg("investments.positionsPanel.indisponible")}</span>}</span>
                <span className={`text-right tabular-nums ${latent == null ? "text-gray-400" : latent >= 0 ? "text-positive" : "text-negative"}`}>
                  {latent == null ? "—" : <>{latent >= 0 ? "+" : "−"}<Amount value={Math.abs(latent)} /></>}
                  {own && own.pct != null && <span className="block text-caption">{own.pct >= 0 ? "+" : "−"}{num(Math.abs(own.pct * 100), 1)} %</span>}
                  {own && own.pct == null && own.gain != null && <span className="block text-caption text-muted">Reçu gratuitement</span>}
                </span>
              </div>
              <LotsToggle lots={allLots.filter((l) => l.key === it.key)} open={lotsOpen === it.key} onToggle={() => setLotsOpen(lotsOpen === it.key ? null : it.key)} price={it.price} rates={s.rates} priceEur={pEur(it.key)} />
              {it.reason && it.status !== "ok" && <p className="text-xs text-muted mt-1.5">{it.reason}{s.priceErrors[it.key] ? ` Source : ${s.priceErrors[it.key]}` : ""}</p>}
              {editing === it.key && i && <InstrumentEditor instrument={i} history={s.histories[i.id] ?? []} onSaved={() => { s.refreshPrices(); }} />}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted">
        Fraîcheur : un cours de marché est périmé après {thresholds.live} jours, une VNI quotidienne après {thresholds.daily} jours, une valeur manuelle après {thresholds.manual} jours. Cliquez sur un instrument pour préciser son type, son ISIN, ses frais ou saisir une VNI.
      </p>
    </div>
  );
}

// Lots d'une position : origine, statut, capital propre, apport employeur, valeur actuelle.
function LotsToggle({ lots, open, onToggle, price, rates, priceEur }: { lots: Lot[]; open: boolean; onToggle: () => void; price: { price: number; currency: string } | null; rates: Record<string, number>; priceEur: number | null }) {
  const shown = lots.filter((l) => l.status !== "sold");
  const mixed = shown.some((l) => l.acquisitionType !== "purchase") || shown.length > 1;
  if (!mixed) return null;
  const r = (c: string) => rateOf(rates, c);
  const unvested = shown.filter((l) => l.status === "unvested").length;
  return (
    <div className="mt-2">
      <button type="button" onClick={onToggle} aria-expanded={open} className="text-caption text-muted hover:text-ink underline-offset-2 hover:underline">
        {open ? "Masquer les lots" : `Voir les ${shown.length} lots`}{unvested ? ` · ${unvested} non acquis` : ""}
      </button>
      {open && (
        <ul className="mt-2 space-y-2 lg:space-y-0 lg:divide-y lg:divide-line lg:border-y lg:border-line">
          <li aria-hidden="true" className="hidden lg:grid grid-cols-[1.6fr_0.9fr_1fr_1fr_1fr] gap-x-4 py-1.5 text-caption text-muted">
            <span>{msg("investments.positionsPanel.lot")}</span><span className="text-right">{msg("investments.positionsPanel.quantite")}</span><span className="text-right">{msg("investments.positionsPanel.votre_argent")}</span><span className="text-right">{msg("investments.positionsPanel.apport_employeur")}</span><span className="text-right">{msg("investments.positionsPanel.valeur")}</span>
          </li>
          {shown.map((l) => {
            const qty = l.status === "unvested" || l.status === "forfeited" ? l.quantity : l.remaining;
            const share = l.quantity > 0 ? qty / l.quantity : 0;
            const value = price && l.status !== "forfeited" ? qty * price.price * r(price.currency) : null;
            return (
              <li key={l.id} className="rounded-lg border border-line lg:border-0 lg:rounded-none p-3 lg:px-0 lg:py-2 grid grid-cols-2 lg:grid-cols-[1.6fr_0.9fr_1fr_1fr_1fr] gap-x-4 gap-y-1 text-small items-center">
                <span className="col-span-2 lg:col-span-1 flex flex-wrap items-center gap-1.5">
                  <span className="tabular-nums text-muted">{formatDate(l.date)}</span>
                  <AcqBadge type={l.acquisitionType} />
                  <LotStatusBadge status={l.status} lockUntil={l.lockUntil} vestDate={l.date} />
                </span>
                <span className="lg:text-right tabular-nums"><span className="lg:hidden text-caption text-muted">{msg("investments.positionsPanel.quantite_2")}</span>{formatNumber(qty, 4)}</span>
                <span className="text-right tabular-nums"><span className="lg:hidden text-caption text-muted block">{msg("investments.positionsPanel.votre_argent")}</span><Amount value={l.own * share * r(l.currency)} /></span>
                <span className="text-right tabular-nums text-employer"><span className="lg:hidden text-caption text-muted block">{msg("investments.positionsPanel.apport_employeur")}</span>{l.employer == null ? (l.status === "unvested" ? <span className="text-muted">{msg("investments.positionsPanel.a_l_acquisition")}</span> : <span className="text-warning">{msg("investments.positionsPanel.a_completer")}</span>) : l.employer > 0 ? <Amount value={l.employer * share * r(l.currency)} /> : <span className="text-muted">—</span>}</span>
                <span className="text-right tabular-nums"><span className="lg:hidden text-caption text-muted block">{l.status === "unvested" ? "Valeur indicative" : "Valeur actuelle"}</span>{value == null ? <span className="text-muted">—</span> : <Amount value={value} />}
                  {(l.status === "locked" || l.status === "available") && (() => { const lr = lotReturn(l, priceEur, rates); if (lr.gain == null) return null;
                    return <span className={`block text-caption ${lr.gain >= 0 ? "text-positive" : "text-negative"}`}>
                      {lr.pct != null ? `${lr.pct >= 0 ? "+" : "−"}${num(Math.abs(lr.pct * 100), 1)} %` : <>Reçu gratuitement · +<Amount value={lr.gain} digits={0} /></>}
                      {lr.pct == null && lr.sinceReceipt != null && <span className="block text-muted">Évolution depuis réception : {lr.sinceReceipt >= 0 ? "+" : "−"}{num(Math.abs(lr.sinceReceipt * 100), 1)} %</span>}
                    </span>; })()}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// Champ libellé — défini hors du rendu pour ne pas recréer les champs (perte de focus)
function L({ t, children }: { t: string; children: React.ReactNode }) {
  return <label className="block"><span className="text-xs text-muted">{t}</span><span className="block mt-1">{children}</span></label>;
}

function InstrumentEditor({ instrument, history, onSaved }: { instrument: Instrument; history: { date: string; price: number; currency: string; source: string }[]; onSaved: () => void }) {
  const [f, setF] = useState({ ...instrument, ter: instrument.ter ?? ("" as any), isin: instrument.isin ?? "" });
  const [notice, setNotice] = useState<string | null>(null);
  const [nav, setNav] = useState({ date: localToday(), price: "" });
  const isInsurance = f.type === "pension_insurance";

  async function save() {
    setNotice(null);
    const body: any = {
      name: f.name, type: f.type, currency: f.currency, priceSource: f.priceSource, priceFrequency: f.priceFrequency,
      ter: f.ter === "" ? null : Number(f.ter), assetClass: f.assetClass || null, region: f.region || null, sector: f.sector || null,
      isPensionSavings: f.isPensionSavings, isin: f.isin ? f.isin.toUpperCase() : null,
      tobClass: f.tobClass || null, reyndersApplicable: !!f.reyndersApplicable,
      isEmployer: !!f.isEmployer, lotMethod: f.lotMethod === "lifo" ? "lifo" : "fifo",
    };
    const r = await sendJson(`/api/instruments/${instrument.id}`, "PATCH", body);
    setNotice(r.ok ? "Enregistré." : await errorOf(r, "Erreur"));
    if (r.ok) onSaved();
  }
  async function addNav() {
    setNotice(null);
    const r = await sendJson(`/api/instruments/${instrument.id}/prices`, "POST", { date: nav.date, price: Number(nav.price), source: isInsurance ? "statement" : "manual" });
    setNotice(r.ok ? "Valeur ajoutée." : await errorOf(r, "Erreur"));
    if (r.ok) { setNav((n) => ({ ...n, price: "" })); onSaved(); }
  }
  return (
    <div className="mt-4 pt-4 border-t border-line grid gap-6 lg:grid-cols-2">
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><L t="Nom"><input className={inputClass} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></L></div>
        <L t="Type"><select className={inputClass} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value, ...(e.target.value === "pension_insurance" ? { priceSource: "manual", priceFrequency: "manual", isPensionSavings: true } : e.target.value === "pension_fund" ? { isPensionSavings: true } : {}) })}>
          {Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></L>
        <L t="ISIN"><input className={inputClass} value={f.isin} placeholder={msg("investments.positionsPanel.be0123456789")} onChange={(e) => setF({ ...f, isin: e.target.value.toUpperCase() })} /></L>
        <L t="Source du prix"><select className={inputClass} value={f.priceSource} onChange={(e) => setF({ ...f, priceSource: e.target.value, priceFrequency: e.target.value === "manual" ? "manual" : e.target.value === "eodhd" ? "daily" : "live" })}>
          <option value="market">{msg("investments.positionsPanel.cours_de_marche_ticker")}</option><option value="eodhd">{msg("investments.positionsPanel.vni_par_isin_eodhd")}</option><option value="manual">{msg("investments.positionsPanel.saisie_manuelle_releve")}</option>
        </select></L>
        <L t="Devise"><input className={inputClass} value={f.currency} maxLength={3} onChange={(e) => setF({ ...f, currency: e.target.value.toUpperCase() })} /></L>
        <L t="Frais courants (TER, % / an)"><input className={inputClass} type="number" step="0.01" min="0" value={f.ter as any} onChange={(e) => setF({ ...f, ter: e.target.value as any })} /></L>
        <L t="Classe d'actifs"><select className={inputClass} value={f.assetClass ?? ""} onChange={(e) => setF({ ...f, assetClass: e.target.value || null })}>
          <option value="">—</option><option value="equity">{msg("investments.privateInvestments.actions")}</option><option value="bond">{msg("investments.positionsPanel.obligations")}</option><option value="mixed">{msg("investments.positionsPanel.mixte")}</option><option value="real_estate">{msg("investments.positionsPanel.immobilier")}</option><option value="cash">{msg("investments.patrimoineEnsemble.liquidites")}</option><option value="other">{msg("investments.positionsPanel.autre")}</option>
        </select></L>
        <L t="Région"><input className={inputClass} value={f.region ?? ""} placeholder={msg("investments.positionsPanel.monde_europe")} onChange={(e) => setF({ ...f, region: e.target.value })} /></L>
        <L t="Secteur"><input className={inputClass} value={f.sector ?? ""} onChange={(e) => setF({ ...f, sector: e.target.value })} /></L>
        <div className="col-span-2"><L t="Catégorie TOB (taxe sur les opérations de bourse)"><select className={inputClass} value={f.tobClass ?? ""} onChange={(e) => setF({ ...f, tobClass: e.target.value || null })}>
          <option value="">{msg("investments.positionsPanel.non_precisee")}</option>{Object.entries(TOB_CLASS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></L></div>
        <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" className="w-4 h-4 accent-[var(--accent)]" checked={!!f.reyndersApplicable} onChange={(e) => setF({ ...f, reyndersApplicable: e.target.checked })} />{msg("investments.positionsPanel.fonds_soumis_a_la")}</label>
        <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" className="w-4 h-4 accent-[var(--accent)]" checked={!!f.isEmployer} onChange={(e) => setF({ ...f, isEmployer: e.target.checked })} />{msg("investments.positionsPanel.action_de_mon_employeur")}</label>
        <L t="Lots vendus en premier"><select className={`${fieldBase} w-full px-2.5 py-1.5`} value={f.lotMethod ?? "fifo"} onChange={(e) => setF({ ...f, lotMethod: e.target.value })}><option value="fifo">{msg("investments.positionsPanel.les_plus_anciens_fifo")}</option><option value="lifo">{msg("investments.positionsPanel.les_plus_recents_lifo")}</option></select></L>
        <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" className="w-4 h-4 accent-[var(--accent)]" checked={f.isPensionSavings} onChange={(e) => setF({ ...f, isPensionSavings: e.target.checked })} />{msg("investments.positionsPanel.produit_d_epargne_pension")}</label>
        <div className="col-span-2 flex items-center gap-3"><Button variant="primary" onClick={save}>{msg("investments.estateClient.enregistrer")}</Button>{notice && <span className="text-xs text-muted" role="status">{notice}</span>}</div>
      </div>
      <div>
        <h3 className="text-sm font-semibold">{isInsurance ? "Valeur du contrat (relevé)" : "Ajouter une VNI / un prix"}</h3>
        <p className="text-xs text-muted mt-0.5">{isInsurance ? "Une assurance épargne-pension n'a pas de VNI : saisissez la valeur indiquée sur votre relevé." : "Prioritaire sur la source automatique le même jour."}</p>
        <div className="flex flex-wrap items-end gap-2 mt-3">
          <L t="Date"><input type="date" className={inputClass} value={nav.date} max={localToday()} onChange={(e) => setNav({ ...nav, date: e.target.value })} /></L>
          <L t={isInsurance ? "Valeur totale" : `Prix (${f.currency})`}><input type="number" step="0.0001" min="0" className={`${inputClass} w-32`} value={nav.price} onChange={(e) => setNav({ ...nav, price: e.target.value })} /></L>
          <Button variant="secondary" onClick={addNav} disabled={!nav.price}>{msg("investments.privateInvestments.ajouter")}</Button>
        </div>
        <h3 className="text-xs text-muted mt-5 mb-1">{msg("investments.positionsPanel.derniers_prix_enregistres")}</h3>
        <ul className="text-xs divide-y divide-line max-h-48 overflow-auto">
          {[...history].reverse().slice(0, 12).map((h) => (
            <li key={h.date + h.source} className="flex justify-between py-1 tabular-nums"><span>{formatDate(h.date)} · {SOURCE_LABEL[h.source] ?? h.source}</span><span>{formatNumber(h.price, 4)} {h.currency}</span></li>
          ))}
          {history.length === 0 && <li className="py-1 text-muted">{msg("investments.positionsPanel.aucun_prix_enregistre")}</li>}
        </ul>
      </div>
    </div>
  );
}
