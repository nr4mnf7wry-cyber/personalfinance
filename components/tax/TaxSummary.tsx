"use client";

import Link from "next/link";
import { BarChart, Bar, XAxis, YAxis, Tooltip, Cell, CartesianGrid, Legend, LabelList } from "recharts";
import { ChartFrame, MoneyTooltip, MONEY_AXIS } from "@/components/charts/kit";
import LazyChart from "@/components/charts/LazyChart";
import { Disclaimer, Limits } from "@/components/tax/TaxDetail";
import TaxLines, { KindBadge } from "@/components/tax/TaxLines";
import TaxOpportunities, { OpportunityCard } from "@/components/tax/TaxOpportunities";
import { type TaxSheet as Sheet } from "@/components/tax/useTaxSheet";
import Amount from "@/components/ui/Amount";
import InfoTip from "@/components/ui/InfoTip";
import { PrimaryKpi, KpiRow } from "@/components/ui/Kpi";
import { formatDateTime, formatEur, formatPct, formatPctSmart } from "@/lib/format";
import { msg } from "@/lib/i18n/tax";
import { completeness } from "@/lib/tax/profile";
import { AXIS_TICK, GRID, INK, VIZ, POSITIVE, NEGATIVE, UNKNOWN, CURSOR_FILL, axisEuro } from "@/lib/theme";

export function Synthese({ t, year, go }: { t: Sheet; year: number; go: (p: Record<string, string | null>) => void }) {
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
          note={<>{t.calculating && <span className="text-accent-strong mr-1" role="status">Calcul…</span>}Calcul {t.lastRun.at ? formatDateTime(t.lastRun.at) : "à l'instant"}{t.result!.persons.some((p) => p.factor !== 1) && <>{msg("tax.taxSummary.projection_sur_12_mois")}<InfoTip text={msg("tax.taxSummary.les_montants_partiels_du")} /></>}</>} />
        <div className="mt-2 flex items-center gap-2"><KindBadge kind={kind} />{!r.complete && <span className="text-caption text-warning">{msg("tax.taxSummary.estimation_incomplete")}</span>}{r.toCheck > 0 && <Link href="/parametres/fiscalite" className="text-caption text-muted underline underline-offset-2">{r.toCheck} paramètre{r.toCheck > 1 ? "s" : ""} à vérifier</Link>}</div>
        <p className={`mt-4 text-h1 tabular-nums ${refund ? "text-positive" : "text-ink"}`}>
          {refund ? "Remboursement attendu : " : "Supplément à payer : "}<Amount value={Math.abs(r.ipp.result)} digits={0} />
        </p>
        <p className="text-caption text-muted mt-1">{msg("tax.taxSummary.impot_des_personnes_physiques")}<Amount value={r.ipp.total} digits={0} />{msg("tax.taxSummary.precomptes_et_versements")}<Amount value={r.ipp.credits} digits={0} />.{r.assessmentBy && <InfoTip text={`Avertissement-extrait de rôle attendu au plus tard le ${r.assessmentBy} (indicatif).`} />}</p>
        <KpiRow items={[
          { label: msg("tax.taxSummary.taux_moyen"), value: r.averageRate, isPct: true, },
          { label: msg("tax.taxScenarios.taux_marginal"), value: r.marginalRate, isPct: true, note: r.marginalRate == null ? "aucun salaire saisi" : undefined },
          { label: msg("tax.taxScenarios.revenu_disponible_net"), value: r.netDisposable },
          { label: msg("tax.taxSummary.deja_paye"), value: r.alreadyPaid, note: <>{msg("tax.taxSummary.reste_estime")}<Amount value={r.stillDue} digits={0} /></> },
        ]} />
      </section>

      {(comp.missing.length > 0 || r.warnings.length > 0) && (
        <section className="card p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-h3 text-ink">Profil fiscal complet à {comp.pct} %{comp.missing.length > 0 && <span className="font-normal text-muted"> — {comp.missing.length} information{comp.missing.length > 1 ? "s" : ""} manquante{comp.missing.length > 1 ? "s" : ""}</span>}</h2>
            <button className="text-small text-accent-strong underline-offset-2 hover:underline" onClick={() => go({ vue: "profil", etape: comp.missing[0]?.step ?? null })}>{msg("tax.taxSummary.completer_le_profil")}</button>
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
        <ChartFrame title={msg("tax.taxSummary.repartition_par_type_de")} question={msg("tax.taxSummary.ou_partent_vos_impots")}
          summary={r.burden.length ? `${r.burden[0].label} représente ${formatPct(r.burden[0].amount / sumBurden * 100, 0)} du total.` : "Aucun prélèvement calculé."}
          table={{ columns: [{ label: msg("tax.taxSummary.prelevement") }, { label: msg("tax.debtsClient.montant"), numeric: true }, { label: msg("tax.taxSummary.part"), numeric: true, pct: true }], rows: r.burden.map((b) => [b.label, b.amount, b.amount / sumBurden * 100]) }}>
          <div style={{ height: Math.max(r.burden.length * 40 + 50, 140) }}>
            <LazyChart width="100%" height="100%">
              <BarChart data={r.burden.map((b) => ({ name: b.label, Montant: b.amount, pct: b.amount / sumBurden * 100 }))} layout="vertical" margin={{ left: 8, right: 48 }}>
                <CartesianGrid stroke={GRID} horizontal={false} />
                <XAxis type="number" className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} />
                <YAxis type="category" dataKey="name" width={120} tick={{ ...AXIS_TICK, fontSize: 11 }} interval={0} />
                <Tooltip content={<MoneyTooltip pctKeys={["pct"]} />} cursor={{ fill: CURSOR_FILL }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Montant" fill={VIZ[0]} radius={[0, 3, 3, 0]} isAnimationActive={false}>
                  <LabelList dataKey="pct" position="right" formatter={(v: number) => (v < 1 ? "<1\u00a0%" : formatPctSmart(v, 0).replace(" ", "\u00a0"))} style={{ fontSize: 11, fill: INK }} />
                </Bar>
              </BarChart>
            </LazyChart>
          </div>
        </ChartFrame>
        <CashFlow t={t} year={year} />
      </section>

      <section>
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="text-h3 text-ink">{msg("tax.taxSummary.opportunites")}</h2>
          <button onClick={() => go({ vue: "opportunites" })} className="text-small text-accent-strong hover:underline underline-offset-2">Toutes ({t.opportunities.length}) →</button>
        </div>
        {t.opportunities.length ? <div className="grid md:grid-cols-3 gap-4">{t.opportunities.slice(0, 3).map((o) => <OpportunityCard key={o.key} o={o} compact />)}</div>
          : <p className="text-small text-muted">{msg("tax.taxSummary.aucune_opportunite_detectee_avec")}</p>}
      </section>

      <details className="text-small">
        <summary className="cursor-pointer text-muted">Ce qui a changé depuis le dernier calcul{t.lastRun.changes.length ? ` (${t.lastRun.changes.length})` : ""}</summary>
        {t.lastRun.changes.length ? (
          <ul className="mt-2 space-y-1">{t.lastRun.changes.map((c, i) => <li key={i} className="flex justify-between gap-4 border-b border-line py-1"><span>{c.label}</span><span className="tabular-nums money">{c.delta > 0 ? "+" : "−"}{formatEur(Math.abs(c.delta), 0)}</span></li>)}</ul>
        ) : <p className="mt-2 text-muted">{msg("tax.taxSummary.aucun_changement_depuis_le")}</p>}
      </details>
      <Limits />
    </div>
  );
}

export function Waterfall({ t, part }: { t: Sheet; part: "income" | "tax" }) {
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
      table={{ columns: [{ label: msg("tax.taxSummary.etape") }, { label: msg("tax.debtsClient.montant"), numeric: true }], rows: data.map((d) => [d.name, d.raw]) }}>
      <div style={{ height: data.length * 44 + 60 }}>
        <LazyChart width="100%" height="100%">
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
        </LazyChart>
      </div>
    </ChartFrame>
  );
}

export function CashFlow({ t, year }: { t: Sheet; year: number }) {
  const m = t.result!.monthly;
  const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  const data = m.map((x) => ({ name: MONTHS[x.month - 1], "Payé": x.paid || null, "Attendu": x.projected || null }));
  const paid = m.reduce((a, x) => a + x.paid, 0);
  return (
    <ChartFrame title={msg("tax.taxSummary.deja_paye_et_attendu")} question={msg("tax.taxSummary.retenues_sur_salaire_et")}
      summary={`${formatEur(paid, 0)} retenus en ${year} d'après les montants saisis ; le solde de l'impôt est réglé après l'avertissement-extrait de rôle.`}
      table={{ columns: [{ label: msg("tax.patrimoineEnsemble.mois") }, { label: msg("tax.taxSummary.paye"), numeric: true }, { label: msg("tax.taxSummary.attendu"), numeric: true }], rows: data.map((d) => [d.name, d["Payé"], d["Attendu"]]) }}>
      <div className="h-56">
        <LazyChart width="100%" height="100%">
          <BarChart data={data} margin={{ left: 0, right: 8 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="name" tick={AXIS_TICK} interval="preserveStartEnd" minTickGap={6} />
            <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} />
            <Tooltip content={<MoneyTooltip />} cursor={{ fill: CURSOR_FILL }} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="Payé" stackId="a" fill={VIZ[0]} isAnimationActive={false} />
            <Bar dataKey="Attendu" stackId="a" fill={UNKNOWN} isAnimationActive={false} />
          </BarChart>
        </LazyChart>
      </div>
    </ChartFrame>
  );
}
