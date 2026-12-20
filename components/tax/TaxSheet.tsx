"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell, CartesianGrid, Legend, LabelList } from "recharts";
import PageHeader from "@/components/ui/PageHeader";
import { PrimaryKpi, KpiRow } from "@/components/ui/Kpi";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import InfoTip from "@/components/ui/InfoTip";
import { Money } from "@/components/BlurToggle";
import { ChartFrame, MoneyTooltip, MONEY_AXIS } from "@/components/charts/kit";
import { AXIS_TICK, GRID, INK, VIZ, POSITIVE, NEGATIVE, UNKNOWN, CURSOR_FILL, axisEuro } from "@/lib/theme";
import { formatPct, formatPctSmart, formatEur } from "@/lib/format";
import { downloadCsv } from "@/lib/csv";
import { completeness } from "@/lib/taxProfile";
import TaxYearView from "@/components/TaxYearView";
import TaxLines, { KindBadge } from "./TaxLines";
import { useTaxSheet, type TaxSheet as Sheet } from "./useTaxSheet";
import TaxProfileWizard from "./TaxProfileWizard";
import TaxOpportunities, { OpportunityCard } from "./TaxOpportunities";
import TaxScenarios from "./TaxScenarios";

const VIEWS = [
  { id: "synthese", label: "Synthèse" }, { id: "revenus", label: "Revenus" }, { id: "deductions", label: "Déductions & réductions" },
  { id: "placements", label: "Patrimoine & placements" }, { id: "autres", label: "Autres taxes" }, { id: "opportunites", label: "Opportunités" },
  { id: "scenarios", label: "Scénarios" }, { id: "profil", label: "Profil fiscal" },
] as const;
type View = (typeof VIEWS)[number]["id"];

export default function TaxSheet() {
  const router = useRouter();
  const sp = useSearchParams() ?? new URLSearchParams();
  const now = new Date().getFullYear();
  const year = Number(sp.get("annee")) || now;
  const view = (VIEWS.find((v) => v.id === sp.get("vue"))?.id ?? "synthese") as View;
  const go = (patch: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) { if (v == null) q.delete(k); else q.set(k, v); }
    router.replace(`/projeter/fiscalite?${q.toString()}`, { scroll: false });
  };
  const t = useTaxSheet(year);
  const years = useMemo(() => Array.from(new Set([now, now - 1, ...Array.from(new Set((t.params ?? []).map((p: any) => p.incomeYear)))])).filter((y) => y >= 2025).sort((a, b) => b - a), [t.params, now]);

  const exportCsv = () => {
    if (!t.result) return;
    const rows: (string | number)[][] = [["Section", "Ligne", "Montant (EUR)", "Statut", "Traitement", "Source"]];
    t.result.lines.forEach((l) => rows.push([l.section, l.label, l.amount == null ? "" : l.amount.toFixed(2), l.status, l.treatment, l.source]));
    rows.push(["", "Simulation pour préparer la déclaration — pas un conseil fiscal", "", "", "", ""]);
    downloadCsv(`fiche-fiscale-revenus-${year}.csv`, rows);
  };

  return (
    <div>
      <PageHeader title="Fiscalité" subtitle={`Revenus ${year} · exercice d'imposition ${year + 1}`}
        menu={[{ label: "Exporter la fiche en CSV", onClick: exportCsv }, { label: "Paramètres fiscaux et sources", href: "/parametres/fiscalite" }]}>
        <select aria-label="Année de revenus" className="text-sm border border-gray-300 rounded-lg px-3 py-2 bg-surface" value={year} onChange={(e) => go({ annee: e.target.value })}>
          {years.map((y) => <option key={y} value={y}>Revenus {y} · exercice {y + 1}</option>)}
        </select>
      </PageHeader>

      <div className="-mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto mb-5">
        <div role="tablist" aria-label="Vues de la fiche fiscale" className="inline-flex gap-0.5 rounded-lg bg-gray-100 p-1 min-w-max">
          {VIEWS.map((v) => (
            <button key={v.id} role="tab" aria-selected={view === v.id} onClick={() => go({ vue: v.id === "synthese" ? null : v.id, etape: null })}
              className={`text-small px-3 py-1.5 rounded-md whitespace-nowrap transition-colors ${view === v.id ? "bg-surface text-ink font-medium shadow-sm" : "text-muted hover:text-ink"}`}>{v.label}</button>
          ))}
        </div>
      </div>

      {t.error ? <ErrorState message={t.error} onRetry={t.refresh} />
        : t.loading || !t.result || !t.profile ? <PageSkeleton rows={6} />
        : (
          <>
            {!t.encryption && <p className="text-small text-warning bg-warning-soft border border-warning-line rounded-md px-3 py-2 mb-4">Chiffrement non configuré : le profil fiscal ne peut pas être enregistré (les données fiscales ne sont jamais stockées en clair).</p>}
            {view === "synthese" && <Synthese t={t} year={year} go={go} />}
            {view === "revenus" && <Detail t={t} section="revenus" />}
            {view === "deductions" && <Detail t={t} section="deductions" />}
            {view === "placements" && (
              <div className="space-y-8">
                <TaxLines lines={t.result.lines.filter((l) => l.section === "placements")} title="Placements dans la fiche fiscale" empty="Aucun revenu de placement ni taxe sur les placements pour cette année." />
                <div>
                  <h2 className="text-h3 text-ink mb-1">Détail par rubrique</h2>
                  <p className="text-caption text-muted mb-3">Saisie des intérêts, épargne-pension, plus-values, TOB et actions de l'employeur — repris automatiquement dans la fiche.</p>
                  <TaxYearView embeddedYear={year} onChange={t.refreshInterest} />
                </div>
              </div>
            )}
            {view === "autres" && <Detail t={t} section="autres" />}
            {view === "opportunites" && <TaxOpportunities t={t} year={year} />}
            {view === "scenarios" && <TaxScenarios t={t} year={year} />}
            {view === "profil" && <TaxProfileWizard t={t} year={year} step={sp.get("etape")} onStep={(s) => go({ etape: s })} />}
          </>
        )}
    </div>
  );
}

function Disclaimer() {
  return <p className="text-caption text-muted mb-5">Simulation pour préparer votre déclaration — pas une déclaration ni un conseil fiscal. Chaque montant s'ouvre pour montrer son calcul et ses sources.</p>;
}

function Synthese({ t, year, go }: { t: Sheet; year: number; go: (p: Record<string, string | null>) => void }) {
  const r = t.result!;
  const comp = completeness(t.profile!);
  const refund = r.ipp.result < 0;
  const kind = r.provisional ? "provisoire" : "estimation";
  const sumBurden = r.burden.reduce((a, b) => a + b.amount, 0);
  return (
    <div className="space-y-8">
      <Disclaimer />
      <section>
        <PrimaryKpi label={`Impôts et prélèvements estimés ${year}`} value={r.totalBurden}
          note={<>Dernier calcul : {t.lastRun.at ? t.lastRun.at.toLocaleString("fr-BE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "à l'instant"}{t.result!.persons.some((p) => p.factor !== 1) && <> · Projection sur 12 mois à partir des mois saisis <InfoTip text="Les montants partiels du profil (salaire, cotisations, précompte) sont projetés sur l'année : montant × 12 / mois couverts. Désactivable dans le profil fiscal." /></>}</>} />
        <div className="mt-2 flex items-center gap-2"><KindBadge kind={kind} />{!r.complete && <span className="text-caption text-warning">Estimation incomplète</span>}{r.toCheck > 0 && <Link href="/parametres/fiscalite" className="text-caption text-muted underline underline-offset-2">{r.toCheck} paramètre{r.toCheck > 1 ? "s" : ""} à vérifier</Link>}</div>
        <p className={`mt-4 text-h1 tabular-nums ${refund ? "text-positive" : "text-ink"}`}>
          {refund ? "Remboursement attendu : " : "Supplément à payer : "}<Money value={Math.abs(r.ipp.result)} digits={0} />
        </p>
        <p className="text-caption text-muted mt-1">Impôt des personnes physiques <Money value={r.ipp.total} digits={0} /> − précomptes et versements <Money value={r.ipp.credits} digits={0} />.{r.assessmentBy && <> Avertissement-extrait de rôle attendu au plus tard le {r.assessmentBy} (indicatif).</>}</p>
        <KpiRow items={[
          { label: "Taux moyen", value: r.averageRate, isPct: true, note: "prélèvements / revenus bruts" },
          { label: "Taux marginal", value: r.marginalRate, isPct: true, note: r.marginalRate == null ? "aucun salaire saisi" : "par euro brut supplémentaire" },
          { label: "Revenu disponible net", value: r.netDisposable, note: "après impôts et prélèvements" },
          { label: "Déjà payé", value: r.alreadyPaid, note: <>reste estimé <Money value={r.stillDue} digits={0} /></> },
        ]} />
      </section>

      {(comp.missing.length > 0 || r.warnings.length > 0) && (
        <section className="card p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-h3 text-ink">Profil fiscal complet à {comp.pct} %{comp.missing.length > 0 && <span className="font-normal text-muted"> — {comp.missing.length} information{comp.missing.length > 1 ? "s" : ""} manquante{comp.missing.length > 1 ? "s" : ""}</span>}</h2>
            <button className="text-small text-accent-strong underline-offset-2 hover:underline" onClick={() => go({ vue: "profil", etape: comp.missing[0]?.step ?? null })}>Compléter le profil →</button>
          </div>
          <div className="h-1.5 bg-gray-100 rounded-full mt-3 overflow-hidden"><div className="h-full bg-ink" style={{ width: `${comp.pct}%` }} /></div>
          <ul className="mt-3 space-y-1.5 text-small">
            {comp.missing.slice(0, 4).map((m) => <li key={m.key}><button onClick={() => go({ vue: "profil", etape: m.step })} className="text-left hover:underline underline-offset-2"><span className="text-ink">{m.label}</span> <span className="text-muted">— {m.impact}</span></button></li>)}
            {r.warnings.slice(0, 4).map((w, i) => <li key={i} className="text-warning">Estimation moins fiable : {w.text}</li>)}
          </ul>
        </section>
      )}

      <section className="grid lg:grid-cols-2 gap-8">
        <Waterfall t={t} part="income" />
        <Waterfall t={t} part="tax" />
      </section>

      <section className="grid lg:grid-cols-2 gap-8">
        <ChartFrame title="Répartition par type de prélèvement" question="Où partent vos impôts et cotisations ?"
          summary={r.burden.length ? `${r.burden[0].label} représente ${formatPct(r.burden[0].amount / sumBurden * 100, 0)} du total.` : "Aucun prélèvement calculé."}
          table={{ columns: [{ label: "Prélèvement" }, { label: "Montant", numeric: true }, { label: "Part", numeric: true, pct: true }], rows: r.burden.map((b) => [b.label, b.amount, b.amount / sumBurden * 100]) }}>
          <div style={{ height: Math.max(r.burden.length * 40 + 50, 140) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={r.burden.map((b) => ({ name: b.label, Montant: b.amount, pct: b.amount / sumBurden * 100 }))} layout="vertical" margin={{ left: 8, right: 48 }}>
                <CartesianGrid stroke={GRID} horizontal={false} />
                <XAxis type="number" className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} />
                <YAxis type="category" dataKey="name" width={120} tick={{ ...AXIS_TICK, fontSize: 11 }} interval={0} />
                <Tooltip content={<MoneyTooltip pctKeys={["pct"]} />} cursor={{ fill: CURSOR_FILL }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Montant" fill={VIZ[0]} radius={[0, 3, 3, 0]} isAnimationActive={false}>
                  <LabelList dataKey="pct" position="right" formatter={(v: number) => (v < 1 ? "< 1 %" : formatPctSmart(v, 0))} style={{ fontSize: 11, fill: INK }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartFrame>
        <CashFlow t={t} year={year} />
      </section>

      <section>
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="text-h3 text-ink">Opportunités</h2>
          <button onClick={() => go({ vue: "opportunites" })} className="text-small text-accent-strong hover:underline underline-offset-2">Toutes ({t.opportunities.length}) →</button>
        </div>
        {t.opportunities.length ? <div className="grid md:grid-cols-3 gap-4">{t.opportunities.slice(0, 3).map((o) => <OpportunityCard key={o.key} o={o} compact />)}</div>
          : <p className="text-small text-muted">Aucune opportunité détectée avec les données actuelles.</p>}
      </section>

      <details className="text-small">
        <summary className="cursor-pointer text-muted">Ce qui a changé depuis le dernier calcul{t.lastRun.changes.length ? ` (${t.lastRun.changes.length})` : ""}</summary>
        {t.lastRun.changes.length ? (
          <ul className="mt-2 space-y-1">{t.lastRun.changes.map((c, i) => <li key={i} className="flex justify-between gap-4 border-b border-line py-1"><span>{c.label}</span><span className="tabular-nums money">{c.delta > 0 ? "+" : "−"}{formatEur(Math.abs(c.delta), 0)}</span></li>)}</ul>
        ) : <p className="mt-2 text-muted">Aucun changement depuis le calcul précédent.</p>}
      </details>
      <Limits />
    </div>
  );
}

function Waterfall({ t, part }: { t: Sheet; part: "income" | "tax" }) {
  const w = t.result!.waterfall;
  const steps = (part === "income" ? w.slice(0, 4) : w.slice(4)).filter((s) => s.kind !== "plus" && s.kind !== "minus" || Math.abs(s.value) >= 0.5);
  let run = 0;
  const data = steps.map((s) => {
    if (s.kind === "start" || s.kind === "subtotal" || s.kind === "end") { run = s.kind === "end" ? s.value : s.value; return { name: s.label, base: Math.min(0, s.value), Montant: Math.abs(s.value), raw: s.value, kind: s.kind }; }
    const from = run; run += s.value;
    return { name: s.label, base: Math.min(from, run), Montant: Math.abs(s.value), raw: s.value, kind: s.kind };
  });
  const color = (k: string, v: number) => k === "minus" ? POSITIVE : k === "plus" ? NEGATIVE : k === "end" ? (v < 0 ? POSITIVE : INK) : VIZ[0];
  const title = part === "income" ? "Du revenu brut au revenu imposable" : "De l'impôt au résultat";
  return (
    <ChartFrame title={title} question={part === "income" ? "Ce qui est retiré avant le calcul de l'impôt" : "Barème, réductions, précomptes"}
      summary={part === "income" ? `Revenu imposable : ${formatEur(data[data.length - 1].raw, 0)}.` : `${data[data.length - 1].name} : ${formatEur(Math.abs(data[data.length - 1].raw), 0)}.`}
      table={{ columns: [{ label: "Étape" }, { label: "Montant", numeric: true }], rows: data.map((d) => [d.name, d.raw]) }}>
      <div style={{ height: data.length * 44 + 60 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }} barCategoryGap={8}>
            <CartesianGrid stroke={GRID} horizontal={false} />
            <XAxis type="number" className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} />
            <YAxis type="category" dataKey="name" width={120} tick={{ ...AXIS_TICK, fontSize: 11 }} interval={0} />
            <Tooltip cursor={{ fill: CURSOR_FILL }} content={(p: any) => <MoneyTooltip active={p.active} label={p.label} payload={p.payload?.length ? [{ name: "Montant", value: p.payload[0].payload.raw, dataKey: "raw", color: color(p.payload[0].payload.kind, p.payload[0].payload.raw), payload: p.payload[0].payload }] : []} />} />
            <Legend payload={[{ value: "Total", type: "square", color: VIZ[0] }, { value: "Diminue", type: "square", color: POSITIVE }, { value: "Augmente", type: "square", color: NEGATIVE }]} wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="base" stackId="w" fill="transparent" isAnimationActive={false} />
            <Bar dataKey="Montant" stackId="w" isAnimationActive={false} radius={[0, 3, 3, 0]}>
              {data.map((d, i) => <Cell key={i} fill={color(d.kind, d.raw)} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}

function CashFlow({ t, year }: { t: Sheet; year: number }) {
  const m = t.result!.monthly;
  const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  const data = m.map((x) => ({ name: MONTHS[x.month - 1], "Payé": x.paid || null, "Attendu": x.projected || null }));
  const paid = m.reduce((a, x) => a + x.paid, 0);
  return (
    <ChartFrame title="Déjà payé et attendu, par mois" question="Retenues sur salaire et taxes sur opérations de bourse"
      summary={`${formatEur(paid, 0)} retenus en ${year} d'après les montants saisis ; le solde de l'impôt est réglé après l'avertissement-extrait de rôle.`}
      table={{ columns: [{ label: "Mois" }, { label: "Payé", numeric: true }, { label: "Attendu", numeric: true }], rows: data.map((d) => [d.name, d["Payé"], d["Attendu"]]) }}>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ left: 0, right: 8 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="name" tick={AXIS_TICK} interval="preserveStartEnd" minTickGap={6} />
            <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} />
            <Tooltip content={<MoneyTooltip />} cursor={{ fill: CURSOR_FILL }} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="Payé" stackId="a" fill={VIZ[0]} isAnimationActive={false} />
            <Bar dataKey="Attendu" stackId="a" fill={UNKNOWN} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}

function Detail({ t, section }: { t: Sheet; section: "revenus" | "deductions" | "autres" }) {
  const r = t.result!;
  const lines = r.lines.filter((l) => l.section === section);
  return (
    <div className="space-y-8">
      <Disclaimer />
      {section === "revenus" && t.budgetIncome.total > 0 && (
        <p className="text-small text-muted">Repère : {t.budgetIncome.months} mois de revenus <strong>nets</strong> saisis dans le Budget pour un total de <Money value={t.budgetIncome.total} digits={0} />. La fiche fiscale a besoin des montants <strong>bruts</strong> de votre fiche 281.10 ou de vos fiches de paie.</p>
      )}
      <TaxLines lines={lines} title={section === "revenus" ? "Revenus" : section === "deductions" ? "Déductions et réductions" : "Autres taxes et prélèvements"}
        empty={section === "deductions" ? "Aucune dépense déductible ni réduction saisie. Complétez l'étape « Déductions » du profil." : section === "autres" ? "Aucune autre taxe saisie." : "Aucun revenu saisi."} />
      {section === "revenus" && <TaxLines lines={r.lines.filter((l) => l.section === "calcul")} title="Calcul de l'impôt" />}
      {section === "autres" && (
        <p className="text-caption text-muted">Taxe de circulation et taxe de mise en circulation : montants à reprendre de vos avis de paiement (le calcul flamand dépend de la norme Euro, du CO2, de la puissance et de la date d'immatriculation : un calcul automatique ne serait pas fiable).</p>
      )}
    </div>
  );
}

function Limits() {
  return (
    <details className="text-small">
      <summary className="cursor-pointer text-muted">Limites du calcul</summary>
      <ul className="mt-2 list-disc pl-5 space-y-1 text-muted">
        <li>Aucune comparaison automatique avec Tax-Calc (SPF Finances) : le site est protégé contre les robots. Les profils de test sont calculés à la main à partir des paramètres publiés.</li>
        <li>Non estimés (signalés quand ils s'appliquent) : réduction pour revenus de remplacement, crédit d'impôt remboursable pour enfants, bonus logement flamand, régularisation finale de la cotisation spéciale de sécurité sociale, titres-services flamands.</li>
        <li>Répartition fédéral / régional de l'impôt non recalculée (neutre pour un salarié en Flandre sans réduction régionale).</li>
        <li>Taxe de circulation et précompte immobilier hors Flandre : montants à saisir.</li>
        <li>Codes de la déclaration : non affichés tant qu'ils ne sont pas vérifiés pour l'exercice {new Date().getFullYear() + 1}.</li>
      </ul>
    </details>
  );
}
