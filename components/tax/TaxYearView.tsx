"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Note } from "@/components/help/Help";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Dialog";
import { fieldBase, inputClass } from "@/components/ui/Field";
import InfoTip from "@/components/ui/InfoTip";
import PageHeader from "@/components/ui/PageHeader";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import { errorOf, getJson, sendJson } from "@/lib/api";
import { downloadCsv } from "@/lib/csv";
import { ACQ_LABEL } from "@/lib/finance/lots";
import { pensionContributionsByYear } from "@/lib/finance/valuation";
import { formatDate, formatNumber } from "@/lib/format";
import { rateOf } from "@/lib/fx/rates";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { msg } from "@/lib/i18n/tax";
import { tobExpected, regulatedSavings, dividendExemption, capitalGains, employerEquityTax, TobClass } from "@/lib/tax/investments";
import { pensionSavingsStatus } from "@/lib/tax/params";

type Interest = { id: string; incomeYear: number; institution: string; accountLabel: string | null; isRegulated: boolean; holder: string; grossInterest: number; withholdingTax: number };
const eur = (v: number) => <Amount value={v} />;

function Section({ title, tip, children, status }: { title: string; tip?: string; children: React.ReactNode; status?: React.ReactNode }) {
  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <h2 className="text-sm font-semibold">{title}{tip && <InfoTip text={tip} />}</h2>
        {status}
      </div>
      {children}
    </section>
  );
}
const Warn = ({ children }: { children: React.ReactNode }) => <p className="text-xs text-warning bg-warning-soft border border-warning-line rounded-md px-3 py-2 mt-2">{children}</p>;
const Row = ({ l, v, strong }: { l: React.ReactNode; v: React.ReactNode; strong?: boolean }) => (
  <div className={`flex justify-between gap-4 py-1.5 text-sm ${strong ? "font-semibold border-t border-line mt-1 pt-2" : ""}`}><dt className={strong ? "" : "text-muted"}>{l}</dt><dd className="tabular-nums text-right">{v}</dd></div>
);

export default function TaxYearView({ embeddedYear, onChange }: { embeddedYear?: number; onChange?: () => void } = {}) {
  const s = useWealthSnapshot();
  const { prefs } = usePreferences();
  const confirmDialog = useConfirm();
  const [yearState, setYear] = useState(new Date().getFullYear());
  const year = embeddedYear ?? yearState;
  const [interest, setInterest] = useState<Interest[]>([]);
  const [form, setForm] = useState({ institution: "", holder: "Moi", grossInterest: "", withholdingTax: "", isRegulated: true });
  const [err, setErr] = useState<string | null>(null);
  // Lecture en échec : erreur affichée, jamais une liste vide (les intérêts disparaîtraient des chiffres)
  const [interestError, setInterestError] = useState<string | null>(null);
  const loadInterest = () => getJson<Interest[]>("/api/interest").then((x) => { setInterest(x); setInterestError(null); onChange?.(); })
    .catch((e: Error) => setInterestError(`Intérêts indisponibles : ${e.message}`));
  // Lecture au montage seulement (comme avant) : la ref évite de relancer la lecture quand `onChange` change
  const loadInterestRef = useRef(loadInterest);
  loadInterestRef.current = loadInterest;
  useEffect(() => { loadInterestRef.current(); }, []);

  const tx = s.transactions as any[];
  const instOf = (id: string | null | undefined) => s.instruments.find((i: any) => i.id === id);
  const params = s.taxParams;

  const pension = useMemo(() => {
    const ids = new Set<string>(s.instruments.filter((i: any) => i.isPensionSavings).map((i: any) => i.id));
    const contributed = pensionContributionsByYear(tx, ids)[year] ?? 0;
    return { hasProducts: ids.size > 0, status: pensionSavingsStatus(params, year, contributed, prefs.pensionRegime?.[String(year)] ?? "30") };
  }, [s.instruments, tx, year, params, prefs.pensionRegime]);
  const savings = useMemo(() => regulatedSavings(params, year, interest), [params, year, interest]);
  const nonRegulated = interest.filter((i) => i.incomeYear === year && !i.isRegulated);
  const dividends = useMemo(() => dividendExemption(params, year, s.dividends.map((d: any) => ({ ...d, instrumentType: instOf(d.instrumentId)?.type ?? "unclassified" })), s.rates), [params, year, s.dividends, s.rates, s.instruments]); // eslint-disable-line react-hooks/exhaustive-deps
  const yearTx = tx.filter((t) => new Date(t.date).getFullYear() === year);
  const tob = useMemo(() => {
    let paid = 0, expected = 0; const unclassified: string[] = []; const gaps: string[] = []; let failed: string | null = null;
    for (const t of yearTx) {
      const r = rateOf(s.rates, t.currency); paid += (t.tob ?? 0) * r;
      if (instOf(t.instrumentId)?.isPensionSavings) continue; // pas de TOB sur l'épargne-pension
      const cls = instOf(t.instrumentId)?.tobClass as TobClass | undefined;
      if (!cls) { unclassified.push(instOf(t.instrumentId)?.name ?? t.ticker); continue; }
      const e = tobExpected(params, year, t.amount * r, cls);
      if (!e.ok) { failed = e.reason; continue; }
      expected += e.value;
      if (Math.abs(e.value - (t.tob ?? 0) * r) > 0.5) gaps.push(`${formatDate(t.date)} ${instOf(t.instrumentId)?.name ?? t.ticker}`);
    }
    return { paid, expected, unclassified: Array.from(new Set(unclassified)), gaps, failed };
  }, [yearTx, params, year, s.rates, s.instruments]); // eslint-disable-line react-hooks/exhaustive-deps
  const reynders = yearTx.reduce((a, t) => a + (t.reyndersTax ?? 0) * rateOf(s.rates, t.currency), 0);
  const costs = yearTx.reduce((a, t) => a + ((t.fees ?? 0) + (t.otherTaxes ?? 0)) * rateOf(s.rates, t.currency), 0);
  const cgt = useMemo(() => capitalGains(params, year, tx, s.instruments, s.histories, s.rates), [params, year, tx, s.instruments, s.histories, s.rates]);
  const emp = useMemo(() => employerEquityTax(params, year, tx, s.dividends, s.employer.instrumentIds, s.rates), [params, year, tx, s.dividends, s.employer.instrumentIds, s.rates]);

  const years = useMemo(() => {
    const ys = new Set<number>([new Date().getFullYear()]);
    tx.forEach((t) => ys.add(new Date(t.date).getFullYear())); interest.forEach((i) => ys.add(i.incomeYear)); s.dividends.forEach((d: any) => ys.add(new Date(d.date).getFullYear()));
    return Array.from(ys).sort((a, b) => b - a);
  }, [tx, interest, s.dividends]);

  async function addInterest(e: React.FormEvent) {
    e.preventDefault(); setErr(null);
    const r = await sendJson("/api/interest", "POST", { incomeYear: year, institution: form.institution, holder: form.holder || "Moi", isRegulated: form.isRegulated, grossInterest: Number(form.grossInterest), withholdingTax: Number(form.withholdingTax) || 0 });
    if (!r.ok) { setErr(await errorOf(r, "Erreur")); return; }
    setForm({ ...form, institution: "", grossInterest: "", withholdingTax: "" }); loadInterest();
  }
  async function removeInterest(id: string) {
    if (!(await confirmDialog({ title: msg("tax.taxYearView.supprimer_cette_ligne_d"), confirmLabel: "Supprimer", danger: true }))) return;
    await sendJson(`/api/interest/${id}`, "DELETE"); loadInterest();
  }

  function exportYear() {
    const rows: (string | number)[][] = [["Rubrique", "Détail", "Montant (EUR)", "Statut"]];
    if (pension.status.ok) rows.push(["Épargne-pension", `Versements ${year}`, pension.status.contributed.toFixed(2), "réel"], ["Épargne-pension", "Avantage fiscal estimé", pension.status.estimatedBenefit.toFixed(2), "estimation"]);
    if (savings.ok) savings.perHolder.forEach((h) => rows.push(["Épargne réglementée", `Intérêts ${h.holder}`, h.gross.toFixed(2), "réel"], ["Épargne réglementée", `Partie imposable ${h.holder}`, h.taxable.toFixed(2), "estimation"]));
    nonRegulated.forEach((i) => rows.push(["Autres intérêts", `${i.institution} (${i.holder})`, i.grossInterest.toFixed(2), "réel"]));
    rows.push(["Dividendes", "Brut", dividends.totals.gross.toFixed(2), "réel"], ["Dividendes", "Précompte retenu", dividends.totals.withheld.toFixed(2), "réel"], ["Dividendes", "Dividendes d'actions (éligibles à l'exonération)", dividends.totals.eligibleGross.toFixed(2), "réel"]);
    if (dividends.ok) rows.push(["Dividendes", "Précompte récupérable estimé", dividends.recoverable.toFixed(2), "estimation"]);
    rows.push(["Transactions", "TOB payée", tob.paid.toFixed(2), "réel"], ["Transactions", "Taxe Reynders retenue", reynders.toFixed(2), "réel"], ["Transactions", "Frais et autres taxes", costs.toFixed(2), "réel"]);
    rows.push(["Plus-values", "Résultat net estimé", cgt.net.toFixed(2), "estimation"], ["Plus-values", "Taxe retenue", cgt.withheld.toFixed(2), "réel"]);
    if (cgt.ok) rows.push(["Plus-values", "Taxe estimée", cgt.estimatedTax.toFixed(2), "estimation"]);
    emp.lots.forEach((l) => rows.push(["Actions de l'employeur", `${String(l.date).slice(0, 10)} ${ACQ_LABEL[l.acquisitionType]} — avantage`, (l.recognized ?? l.estimate ?? 0).toFixed(2), l.recognized != null ? "réel (fiche de paie)" : l.estimate != null ? "estimation" : "non estimé"]));
    if (emp.payrollWithheldTotal > 0) rows.push(["Actions de l'employeur", "Retenu via la paie (déjà imposé)", emp.payrollWithheldTotal.toFixed(2), "réel"]);
    rows.push(["Avertissement", "Aperçu indicatif — pas une déclaration ni un conseil fiscal", "", ""]);
    downloadCsv(`apercu-fiscal-revenus-${year}.csv`, rows);
  }

  if (s.loading) return <PageSkeleton />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;
  if (s.taxParamsError) return <ErrorState message={s.taxParamsError} onRetry={s.refresh} />;
  if (interestError) return <ErrorState message={interestError} onRetry={loadInterest} />;

  return (
    <div>
      {!embeddedYear && <>
      <PageHeader title={msg("tax.taxYearView.fiscalite")} subtitle={`Revenus ${year} · exercice d'imposition ${year + 1}`}
        menu={[{ label: msg("tax.taxYearView.exporter_l_annee_en"), onClick: exportYear }, { label: msg("tax.taxYearView.parametres_fiscaux_et_sources"), href: "/parametres/fiscalite" }]}>
        <select aria-label={msg("tax.taxYearView.annee_de_revenus")} className={`${fieldBase} px-3 py-2`} value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {years.map((y) => <option key={y} value={y}>Revenus {y}</option>)}
        </select>
      </PageHeader>
      <Note>
        Aperçu pour préparer votre déclaration à partir de vos données : <strong>{msg("tax.taxYearView.pas_une_declaration_ni")}</strong>. Chaque estimation indique ses paramètres ;{" "}
        <Link href="/parametres/fiscalite" className="underline underline-offset-2">{msg("tax.taxYearView.sources_et_dates_de")}</Link>.
      </Note>
      </>}

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <Section title={msg("tax.pensionPage.epargne_pension")} tip={msg("tax.taxYearView.reduction_d_impot_sur")}>
          {!pension.hasProducts ? <p className="text-sm text-muted">{msg("tax.taxYearView.aucun_produit_d_epargne")}</p>
            : !pension.status.ok ? <Warn>{pension.status.reason}</Warn> : (
            <dl>
              <Row l="Versements" v={<Amount value={pension.status.contributed} />} />
              <Row l={`Plafond (régime ${pension.status.ratePct} %)`} v={<Amount value={pension.status.ceiling} />} />
              <Row l="Avantage fiscal estimé" v={<Amount value={pension.status.estimatedBenefit} />} strong />
            </dl>
          )}
        </Section>

        <Section title={msg("tax.taxYearView.comptes_d_epargne_reglementes")} tip={msg("tax.taxYearView.les_interets_sont_exoneres")}>
          {!savings.ok ? <Warn>{savings.reason}</Warn> : savings.perHolder.length === 0 ? <p className="text-sm text-muted">Aucun intérêt saisi pour {year}.</p> : (
            <ul className="space-y-2">
              {savings.perHolder.map((h) => (
                <li key={h.holder}><p className="text-sm font-medium">{h.holder}</p>
                  <dl><Row l="Intérêts" v={<Amount value={h.gross} />} /><Row l={<>Exonérés (seuil {eur(savings.exemption)})</>} v={<Amount value={h.exempt} />} />
                    <Row l={`Imposable — précompte ${savings.ratePct} % attendu`} v={<>{eur(h.taxable)} → <Amount value={h.expectedTax} /></>} />
                    {Math.abs(h.withheld - h.expectedTax) > 0.5 && <p className="text-small text-muted">Précompte retenu par les banques : {eur(h.withheld)} — à régulariser via la déclaration si différent.</p>}</dl>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={addInterest} className="grid grid-cols-2 gap-2 mt-4 pt-4 border-t border-line" aria-label={msg("tax.taxYearView.ajouter_des_interets")}>
            <input className={inputClass} placeholder={msg("tax.taxYearView.banque")} required value={form.institution} onChange={(e) => setForm({ ...form, institution: e.target.value })} aria-label={msg("tax.taxYearView.banque")} />
            <input className={inputClass} placeholder={msg("tax.taxYearView.titulaire")} value={form.holder} onChange={(e) => setForm({ ...form, holder: e.target.value })} aria-label={msg("tax.taxYearView.titulaire")} />
            <input className={inputClass} type="number" step="0.01" min="0" placeholder={msg("tax.taxYearView.interets_bruts")} required value={form.grossInterest} onChange={(e) => setForm({ ...form, grossInterest: e.target.value })} aria-label={msg("tax.taxYearView.interets_bruts")} />
            <input className={inputClass} type="number" step="0.01" min="0" placeholder={msg("tax.taxYearView.precompte_retenu")} value={form.withholdingTax} onChange={(e) => setForm({ ...form, withholdingTax: e.target.value })} aria-label={msg("tax.taxYearView.precompte_retenu")} />
            <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" className="w-4 h-4 accent-[var(--accent)]" checked={form.isRegulated} onChange={(e) => setForm({ ...form, isRegulated: e.target.checked })} />{msg("tax.taxYearView.compte_d_epargne_reglemente")}</label>
            <div className="col-span-2 flex items-center gap-3"><Button type="submit" variant="secondary">Ajouter pour {year}</Button>{err && <span role="alert" className="text-sm text-negative">{err}</span>}</div>
          </form>
          {interest.filter((i) => i.incomeYear === year).length > 0 && (
            <ul className="mt-3 text-xs divide-y divide-line">
              {interest.filter((i) => i.incomeYear === year).map((i) => (
                <li key={i.id} className="flex items-center justify-between py-1.5 gap-2"><span>{i.institution} · {i.holder}{!i.isRegulated && " · non réglementé"}</span>
                  <span className="flex items-center gap-2 tabular-nums">{eur(i.grossInterest)}<button className="underline text-muted" onClick={() => removeInterest(i.id)}>{msg("tax.taxYearView.supprimer")}</button></span></li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={msg("tax.taxYearView.dividendes")} tip={msg("tax.taxYearView.l_exoneration_via_la")}>
          <dl>
            <Row l="Dividendes bruts" v={<Amount value={dividends.totals.gross} />} />
            <Row l="Précompte retenu" v={<Amount value={dividends.totals.withheld} />} />
            <Row l="Dont dividendes d'actions (éligibles)" v={<Amount value={dividends.totals.eligibleGross} />} />
            {dividends.ok && <Row l={<>Précompte récupérable estimé ({eur(dividends.exemption)} exonérés)</>} v={<Amount value={dividends.recoverable} />} strong />}
          </dl>
          {!dividends.ok && <Warn>{dividends.reason} L'estimation du précompte récupérable n'est pas affichée.</Warn>}
          {dividends.totals.excludedCount > 0 && <p className="text-small text-muted">{dividends.totals.excludedCount} distribution(s) de fonds/ETF non éligibles — vérifiez le type des instruments.</p>}
        </Section>

        <Section title={msg("tax.taxYearView.taxes_sur_les_transactions")} tip={msg("tax.taxYearView.tob_taxe_sur_les")}>
          <dl>
            <Row l="TOB payée" v={<Amount value={tob.paid} />} />
            {tob.expected > 0 && <Row l="TOB attendue selon les paramètres" v={<Amount value={tob.expected} />} />}
            <Row l="Taxe Reynders retenue" v={<Amount value={reynders} />} />
            <Row l="Frais de courtage et autres taxes" v={<Amount value={costs} />} />
          </dl>
          {tob.failed && <Warn>{tob.failed}</Warn>}
          {tob.unclassified.length > 0 && <p className="text-xs text-muted mt-2">Catégorie TOB non précisée pour : {tob.unclassified.join(", ")} (onglet Positions).</p>}
          {tob.gaps.length > 0 && <p className="text-xs text-warning mt-2">TOB saisie différente du montant attendu : {tob.gaps.join(" ; ")}.</p>}
        </Section>

        <Section title={msg("tax.taxYearView.plus_values_sur_actifs")} tip={msg("tax.taxYearView.taxe_de_10_sur")} status={<span className="text-xs text-muted">{msg("tax.taxYearView.estimation")}</span>}>
          <dl>
            <Row l="Plus-values réalisées" v={<Amount value={cgt.gains} />} />
            <Row l="Moins-values de l'année" v={cgt.losses > 0 ? <>−<Amount value={cgt.losses} /></> : <Amount value={0} />} />
            <Row l={`Résultat net (base : FIFO${cgt.referenceLabel ? `, valeur au ${cgt.referenceLabel} pour les titres déjà détenus` : ""})`} v={<Amount value={cgt.net} />} strong />
            {cgt.ok && <><Row l={<>Exonération ({eur(cgt.exemption)})</>} v={<Amount value={Math.min(cgt.exemption, Math.max(cgt.net, 0))} />} /><Row l={`Taxe estimée (${cgt.ratePct} %)`} v={<Amount value={cgt.estimatedTax} />} strong /></>}
            <Row l="Taxe retenue par les intermédiaires" v={<Amount value={cgt.withheld} />} />
          </dl>
          {!cgt.ok && <Warn>{cgt.reason}</Warn>}
          {cgt.ok && !cgt.verified && <Warn>{msg("tax.taxYearView.le_montant_indexe_de")}</Warn>}
          {cgt.employerBasisUnknown.length > 0 && <Warn>Ventes d'actions reçues de l'employeur non estimées ({cgt.employerBasisUnknown.map((k) => instOf(k)?.name ?? k).join(", ")}) : {cgt.employerBasisReason ?? "valeur d'acquisition à l'acquisition manquante."}</Warn>}
          {cgt.unknownReference.length > 0 && <Warn>Cours du {cgt.referenceLabel} manquant pour {cgt.unknownReference.map((k) => instOf(k)?.name ?? k).join(", ")} : ventes non estimées. Ajoutez ce cours (onglet Positions).</Warn>}
          {cgt.toVerify.length > 0 && <Warn>À vérifier : {cgt.toVerify.join(" ")}</Warn>}
          <Note>Méthode légale : premières parts achetées = premières vendues (FIFO), montants en devise convertis au cours du jour de l'achat et de la vente. Non calculé : option de la valeur d'acquisition réelle ou moyenne pour les titres détenus avant le début de la taxe (sur demande, période transitoire). Hypothèses : pertes compensées dans l'année seulement ; produits d'épargne-pension exclus ; report d'exonération des années précédentes non calculé.</Note>
        </Section>

        {(emp.lots.length > 0 || emp.dividends.count > 0 || emp.sales.length > 0) && (
          <Section title={msg("tax.patrimoineEnsemble.actions_de_l_employeur")} tip={msg("tax.taxYearView.actions_de_matching_gratuites")} status={<span className="text-xs text-muted">{msg("tax.taxYearView.reel_et_estimation")}</span>}>
            <Note>{msg("tax.taxYearView.le_traitement_fiscal_depend")}</Note>
            {emp.lots.length > 0 && (
              <ul className="divide-y divide-line text-sm mb-3">
                {emp.lots.map((l, i) => (
                  <li key={l.id ?? i} className="py-2 flex flex-wrap justify-between gap-x-4 gap-y-1">
                    <span className="min-w-0">{formatDate(l.date)} · {instOf(l.instrumentId ?? "")?.name ?? "—"} · {ACQ_LABEL[l.acquisitionType]} · {formatNumber(l.quantity)} action{l.quantity > 1 ? "s" : ""}{l.planName ? ` · ${l.planName}` : ""}</span>
                    <span className="tabular-nums text-right">
                      {l.recognized != null ? <>{msg("tax.taxYearView.avantage_reconnu")}<Amount value={l.recognized} /> <span className="text-caption text-muted">{msg("tax.taxYearView.fiche_de_paie")}</span></>
                        : l.estimate != null ? <>{msg("tax.taxYearView.avantage_estime")}<Amount value={l.estimate} /> <span className="text-caption text-muted">{l.discountApplied ? "(décote d'indisponibilité, paramètre à vérifier)" : "(valeur − prix payé)"}</span></>
                        : <span className="text-warning">Non estimé : {l.estimateReason}</span>}
                      {l.payrollWithheld != null && <span className="block text-caption text-muted">Retenu via la paie : <Amount value={l.payrollWithheld} />{msg("tax.taxYearView.deja_impose_a_titre")}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <dl>
              {emp.recognizedTotal > 0 && <Row l="Avantages reconnus (fiche de paie)" v={<Amount value={emp.recognizedTotal} />} />}
              {emp.estimatedTotal > 0 && <Row l="Avantages estimés (sans montant de la fiche de paie)" v={<Amount value={emp.estimatedTotal} />} />}
              {emp.payrollWithheldTotal > 0 && <Row l="Retenu via la paie (information)" v={<Amount value={emp.payrollWithheldTotal} />} />}
              {emp.dividends.count > 0 && <><Row l="Dividendes des actions de l'employeur (brut)" v={<Amount value={emp.dividends.gross} />} /><Row l="Précompte retenu sur ces dividendes" v={<Amount value={emp.dividends.withheld} />} /></>}
              {emp.sales.length > 0 && <><Row l={`Ventes d'actions de l'employeur (${emp.sales.length})`} v={<Amount value={emp.sales.reduce((a, x) => a + x.proceeds, 0)} />} /><Row l="Taxes retenues sur ces ventes" v={<Amount value={emp.sales.reduce((a, x) => a + x.cgtWithheld + x.reynders, 0)} />} /></>}
            </dl>
            {emp.estimateMissing > 0 && <Warn>{emp.estimateMissing} lot{emp.estimateMissing > 1 ? "s" : ""} sans estimation : indiquez l'avantage reconnu sur votre fiche de paie (transaction → Modifier), ou complétez les paramètres manquants.</Warn>}
            <Note>{msg("tax.taxYearView.un_avantage_deja_impose")}</Note>
          </Section>
        )}

        <Section title={msg("tax.taxYearView.non_couvert_ici")}>
          <ul className="text-sm text-muted list-disc pl-5 space-y-1">
            <li>{msg("tax.taxYearView.epargne_a_long_terme")}</li>
            <li>{msg("tax.taxYearView.calcul_de_la_taxe")}</li>
          </ul>
        </Section>
      </div>
    </div>
  );
}
