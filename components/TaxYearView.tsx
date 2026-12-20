"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Money } from "@/components/BlurToggle";
import PageHeader from "@/components/ui/PageHeader";
import Button from "@/components/ui/Button";
import InfoTip from "@/components/ui/InfoTip";
import { useConfirm } from "@/components/ui/Dialog";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";
import { usePreferences } from "@/lib/usePreferences";
import { pensionContributionsByYear } from "@/lib/valuation";
import { pensionSavingsStatus } from "@/lib/tax";
import { ACQ_LABEL } from "@/lib/lots";
import { tobExpected, regulatedSavings, dividendExemption, capitalGains, employerEquityTax, TobClass } from "@/lib/belgianTax";
import { rateOf } from "@/lib/rates";
import { downloadCsv } from "@/lib/csv";

type Interest = { id: string; incomeYear: number; institution: string; accountLabel: string | null; isRegulated: boolean; holder: string; grossInterest: number; withholdingTax: number };
const eur = (v: number) => <span className="money tabular-nums">{new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(v)}</span>;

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
  const loadInterest = () => fetch("/api/interest").then((r) => (r.ok ? r.json() : [])).then((x) => { setInterest(x); onChange?.(); }).catch(() => {});
  useEffect(() => { loadInterest(); }, []);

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
      if (Math.abs(e.value - (t.tob ?? 0) * r) > 0.5) gaps.push(`${new Date(t.date).toLocaleDateString("fr-BE")} ${instOf(t.instrumentId)?.name ?? t.ticker}`);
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
    const r = await fetch("/api/interest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ incomeYear: year, institution: form.institution, holder: form.holder || "Moi", isRegulated: form.isRegulated, grossInterest: Number(form.grossInterest), withholdingTax: Number(form.withholdingTax) || 0 }) });
    if (!r.ok) { setErr((await r.json().catch(() => null))?.error ?? "Erreur"); return; }
    setForm({ ...form, institution: "", grossInterest: "", withholdingTax: "" }); loadInterest();
  }
  async function removeInterest(id: string) {
    if (!(await confirmDialog({ title: "Supprimer cette ligne d'intérêts ?", confirmLabel: "Supprimer", danger: true }))) return;
    await fetch(`/api/interest/${id}`, { method: "DELETE" }); loadInterest();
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
  const input = "w-full text-sm border border-gray-300 rounded-lg px-2.5 py-1.5 bg-surface";

  return (
    <div>
      {!embeddedYear && <>
      <PageHeader title="Fiscalité" subtitle={`Revenus ${year} · exercice d'imposition ${year + 1}`}
        menu={[{ label: "Exporter l'année en CSV", onClick: exportYear }, { label: "Paramètres fiscaux et sources", href: "/parametres/fiscalite" }]}>
        <select aria-label="Année de revenus" className="text-sm border border-gray-300 rounded-lg px-3 py-2 bg-surface" value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {years.map((y) => <option key={y} value={y}>Revenus {y}</option>)}
        </select>
      </PageHeader>
      <p className="text-xs text-muted mb-6 max-w-3xl">
        Aperçu pour préparer votre déclaration à partir de vos données : <strong>pas une déclaration ni un conseil fiscal</strong>. Chaque estimation indique ses paramètres ;{" "}
        <Link href="/parametres/fiscalite" className="underline underline-offset-2">sources et dates de vérification</Link>.
      </p>
      </>}

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <Section title="Épargne-pension" tip="Réduction d'impôt sur les versements, jusqu'au plafond du régime choisi (onglet Investissements → Épargne-pension).">
          {!pension.hasProducts ? <p className="text-sm text-muted">Aucun produit d'épargne-pension enregistré.</p>
            : !pension.status.ok ? <Warn>{pension.status.reason}</Warn> : (
            <dl>
              <Row l="Versements" v={<Money value={pension.status.contributed} />} />
              <Row l={`Plafond (régime ${pension.status.ratePct} %)`} v={<Money value={pension.status.ceiling} />} />
              <Row l="Avantage fiscal estimé" v={<Money value={pension.status.estimatedBenefit} />} strong />
            </dl>
          )}
        </Section>

        <Section title="Comptes d'épargne réglementés" tip="Les intérêts sont exonérés par personne jusqu'au seuil de l'année ; au-delà, précompte. Compte joint : saisissez la part de chaque titulaire.">
          {!savings.ok ? <Warn>{savings.reason}</Warn> : savings.perHolder.length === 0 ? <p className="text-sm text-muted">Aucun intérêt saisi pour {year}.</p> : (
            <ul className="space-y-2">
              {savings.perHolder.map((h) => (
                <li key={h.holder}><p className="text-sm font-medium">{h.holder}</p>
                  <dl><Row l="Intérêts" v={<Money value={h.gross} />} /><Row l={<>Exonérés (seuil {eur(savings.exemption)})</>} v={<Money value={h.exempt} />} />
                    <Row l={`Imposable — précompte ${savings.ratePct} % attendu`} v={<>{eur(h.taxable)} → <Money value={h.expectedTax} /></>} />
                    {Math.abs(h.withheld - h.expectedTax) > 0.5 && <p className="text-xs text-muted">Précompte retenu par les banques : {eur(h.withheld)} — à régulariser via la déclaration si différent.</p>}</dl>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={addInterest} className="grid grid-cols-2 gap-2 mt-4 pt-4 border-t border-line" aria-label="Ajouter des intérêts">
            <input className={input} placeholder="Banque" required value={form.institution} onChange={(e) => setForm({ ...form, institution: e.target.value })} aria-label="Banque" />
            <input className={input} placeholder="Titulaire" value={form.holder} onChange={(e) => setForm({ ...form, holder: e.target.value })} aria-label="Titulaire" />
            <input className={input} type="number" step="0.01" min="0" placeholder="Intérêts bruts" required value={form.grossInterest} onChange={(e) => setForm({ ...form, grossInterest: e.target.value })} aria-label="Intérêts bruts" />
            <input className={input} type="number" step="0.01" min="0" placeholder="Précompte retenu" value={form.withholdingTax} onChange={(e) => setForm({ ...form, withholdingTax: e.target.value })} aria-label="Précompte retenu" />
            <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" className="w-4 h-4 accent-[var(--accent)]" checked={form.isRegulated} onChange={(e) => setForm({ ...form, isRegulated: e.target.checked })} />Compte d'épargne réglementé</label>
            <div className="col-span-2 flex items-center gap-3"><Button type="submit" variant="secondary">Ajouter pour {year}</Button>{err && <span role="alert" className="text-sm text-negative">{err}</span>}</div>
          </form>
          {interest.filter((i) => i.incomeYear === year).length > 0 && (
            <ul className="mt-3 text-xs divide-y divide-line">
              {interest.filter((i) => i.incomeYear === year).map((i) => (
                <li key={i.id} className="flex items-center justify-between py-1.5 gap-2"><span>{i.institution} · {i.holder}{!i.isRegulated && " · non réglementé"}</span>
                  <span className="flex items-center gap-2 tabular-nums">{eur(i.grossInterest)}<button className="underline text-muted" onClick={() => removeInterest(i.id)}>supprimer</button></span></li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Dividendes" tip="L'exonération via la déclaration ne concerne que les dividendes d'actions, pas ceux des fonds ou des sicav.">
          <dl>
            <Row l="Dividendes bruts" v={<Money value={dividends.totals.gross} />} />
            <Row l="Précompte retenu" v={<Money value={dividends.totals.withheld} />} />
            <Row l="Dont dividendes d'actions (éligibles)" v={<Money value={dividends.totals.eligibleGross} />} />
            {dividends.ok && <Row l={<>Précompte récupérable estimé ({eur(dividends.exemption)} exonérés)</>} v={<Money value={dividends.recoverable} />} strong />}
          </dl>
          {!dividends.ok && <Warn>{dividends.reason} L'estimation du précompte récupérable n'est pas affichée.</Warn>}
          {dividends.totals.excludedCount > 0 && <p className="text-xs text-muted mt-2">{dividends.totals.excludedCount} distribution(s) de fonds/ETF non éligibles — vérifiez le type des instruments.</p>}
        </Section>

        <Section title="Taxes sur les transactions" tip="TOB : taxe sur les opérations de bourse, prélevée à l'achat et à la vente. Taxe Reynders : retenue par la banque à la vente de certains fonds obligataires.">
          <dl>
            <Row l="TOB payée" v={<Money value={tob.paid} />} />
            {tob.expected > 0 && <Row l="TOB attendue selon les paramètres" v={<Money value={tob.expected} />} />}
            <Row l="Taxe Reynders retenue" v={<Money value={reynders} />} />
            <Row l="Frais de courtage et autres taxes" v={<Money value={costs} />} />
          </dl>
          {tob.failed && <Warn>{tob.failed}</Warn>}
          {tob.unclassified.length > 0 && <p className="text-xs text-muted mt-2">Catégorie TOB non précisée pour : {tob.unclassified.join(", ")} (onglet Positions).</p>}
          {tob.gaps.length > 0 && <p className="text-xs text-warning mt-2">TOB saisie différente du montant attendu : {tob.gaps.join(" ; ")}.</p>}
        </Section>

        <Section title="Plus-values sur actifs financiers" tip="Taxe de 10 % sur les plus-values réalisées depuis 2026, au-delà d'une exonération annuelle. Valeur de référence : cours au 31/12/2025 pour les titres déjà détenus." status={<span className="text-xs text-muted">estimation</span>}>
          <dl>
            <Row l="Plus-values réalisées" v={<Money value={cgt.gains} />} />
            <Row l="Moins-values de l'année" v={cgt.losses > 0 ? <>−<Money value={cgt.losses} /></> : <Money value={0} />} />
            <Row l="Résultat net" v={<Money value={cgt.net} />} strong />
            {cgt.ok && <><Row l={<>Exonération ({eur(cgt.exemption)})</>} v={<Money value={Math.min(cgt.exemption, Math.max(cgt.net, 0))} />} /><Row l={`Taxe estimée (${cgt.ratePct} %)`} v={<Money value={cgt.estimatedTax} />} strong /></>}
            <Row l="Taxe retenue par les intermédiaires" v={<Money value={cgt.withheld} />} />
          </dl>
          {!cgt.ok && <Warn>{cgt.reason}</Warn>}
          {cgt.ok && !cgt.verified && <Warn>Le montant indexé de l'exonération n'est pas encore confirmé : estimation avec le montant de base.</Warn>}
          {cgt.employerBasisUnknown.length > 0 && <Warn>Ventes d'actions reçues de l'employeur non estimées ({cgt.employerBasisUnknown.map((k) => instOf(k)?.name ?? k).join(", ")}) : {cgt.employerBasisReason ?? "valeur d'acquisition à l'acquisition manquante."}</Warn>}
          {cgt.unknownReference.length > 0 && <Warn>Cours du 31/12/2025 manquant pour {cgt.unknownReference.map((k) => instOf(k)?.name ?? k).join(", ")} : ventes non estimées. Ajoutez ce cours (onglet Positions).</Warn>}
          <p className="text-xs text-muted mt-2">Hypothèses : prix moyen pondéré pour identifier les parts vendues (méthode légale non vérifiée) ; pertes compensées dans l'année seulement ; produits d'épargne-pension exclus ; report d'exonération des années précédentes non calculé.</p>
        </Section>

        {(emp.lots.length > 0 || emp.dividends.count > 0 || emp.sales.length > 0) && (
          <Section title="Actions de l'employeur" tip="Actions de matching, gratuites, RSU/PSU et décote des achats via le plan : l'avantage est en principe imposé comme revenu professionnel, souvent déjà via la paie." status={<span className="text-xs text-muted">réel et estimation</span>}>
            <p className="text-xs text-muted mb-3">Le traitement fiscal dépend des conditions de votre plan : vérifiez votre fiche de paie et les documents du plan.</p>
            {emp.lots.length > 0 && (
              <ul className="divide-y divide-line text-sm mb-3">
                {emp.lots.map((l, i) => (
                  <li key={l.id ?? i} className="py-2 flex flex-wrap justify-between gap-x-4 gap-y-1">
                    <span className="min-w-0">{new Date(l.date).toLocaleDateString("fr-BE")} · {instOf(l.instrumentId ?? "")?.name ?? "—"} · {ACQ_LABEL[l.acquisitionType]} · {l.quantity.toLocaleString("fr-BE")} action{l.quantity > 1 ? "s" : ""}{l.planName ? ` · ${l.planName}` : ""}</span>
                    <span className="tabular-nums text-right">
                      {l.recognized != null ? <>Avantage reconnu <Money value={l.recognized} /> <span className="text-caption text-muted">(fiche de paie)</span></>
                        : l.estimate != null ? <>Avantage estimé <Money value={l.estimate} /> <span className="text-caption text-muted">{l.discountApplied ? "(décote d'indisponibilité, paramètre à vérifier)" : "(valeur − prix payé)"}</span></>
                        : <span className="text-warning">Non estimé : {l.estimateReason}</span>}
                      {l.payrollWithheld != null && <span className="block text-caption text-muted">Retenu via la paie : <Money value={l.payrollWithheld} /> — déjà imposé, à titre d'information</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <dl>
              {emp.recognizedTotal > 0 && <Row l="Avantages reconnus (fiche de paie)" v={<Money value={emp.recognizedTotal} />} />}
              {emp.estimatedTotal > 0 && <Row l="Avantages estimés (sans montant de la fiche de paie)" v={<Money value={emp.estimatedTotal} />} />}
              {emp.payrollWithheldTotal > 0 && <Row l="Retenu via la paie (information)" v={<Money value={emp.payrollWithheldTotal} />} />}
              {emp.dividends.count > 0 && <><Row l="Dividendes des actions de l'employeur (brut)" v={<Money value={emp.dividends.gross} />} /><Row l="Précompte retenu sur ces dividendes" v={<Money value={emp.dividends.withheld} />} /></>}
              {emp.sales.length > 0 && <><Row l={`Ventes d'actions de l'employeur (${emp.sales.length})`} v={<Money value={emp.sales.reduce((a, x) => a + x.proceeds, 0)} />} /><Row l="Taxes retenues sur ces ventes" v={<Money value={emp.sales.reduce((a, x) => a + x.cgtWithheld + x.reynders, 0)} />} /></>}
            </dl>
            {emp.estimateMissing > 0 && <Warn>{emp.estimateMissing} lot{emp.estimateMissing > 1 ? "s" : ""} sans estimation : indiquez l'avantage reconnu sur votre fiche de paie (transaction → Modifier), ou complétez les paramètres manquants.</Warn>}
            <p className="text-xs text-muted mt-2">Un avantage déjà imposé via la paie n'est jamais compté comme impôt supplémentaire. L'application ne calcule pas l'impôt dû sur ces avantages.</p>
          </Section>
        )}

        <Section title="Non couvert ici">
          <ul className="text-sm text-muted list-disc pl-5 space-y-1">
            <li>Épargne à long terme et interaction avec le crédit hypothécaire : le plafond dépend de vos revenus professionnels et de règles régionales.</li>
            <li>Calcul de la taxe Reynders : il exige le revenu taxable par part (TIS) publié par chaque fonds. Seul le montant retenu est repris.</li>
          </ul>
        </Section>
      </div>
    </div>
  );
}
