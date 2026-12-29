"use client";
// Hypothèses par année : salaire (indexation, hausse, prime, pécule, 13e mois) et inflation (générale, par pilier, par catégorie).
// Valeurs externes affichées avec leur source et leur date ; vide = « à compléter ».
// Inflation par catégorie : catégories variables de l'utilisateur (cible = nom de la catégorie, comme les lignes du plan).
import { Fragment, useEffect, useMemo, useState } from "react";
import { MonthSelect, OptNumber, SourceNote } from "@/components/settings/PlanInputs";
import { fieldBase } from "@/components/ui/Field";
import InfoTip from "@/components/ui/InfoTip";
import StatusBadge from "@/components/ui/StatusBadge";
import { getJson } from "@/lib/api";
import { PILLAR_LABEL, PILLARS } from "@/lib/calendar/month";
import { formatPct } from "@/lib/format";
import type { Driver } from "@/lib/hooks/usePlanData";
import { setDriver, type DriverRow, type DriversResponse } from "@/lib/hooks/usePlanSettings";

type Row = { type: Driver["type"]; target: string | null; label: string; unit: string; min: number; max: number; month?: boolean; optional?: boolean; tip?: string; removable?: boolean };
const SALARY: Row[] = [
  { type: "indexation", target: null, label: "Indexation", unit: "%", min: -10, max: 30, month: true },
  { type: "raise", target: null, label: "Augmentation", unit: "%", min: -50, max: 100, optional: true },
  { type: "bonus", target: null, label: "Prime annuelle", unit: "€", min: 0, max: 1_000_000, optional: true, tip: "Montant net attendu sur l'année." },
  { type: "bonus", target: "holiday_pay", label: "Pécule de vacances", unit: "€", min: 0, max: 1_000_000, month: true, optional: true, tip: "Vide : montant repris du salaire de l'an dernier." },
  { type: "bonus", target: "thirteenth_month", label: "13e mois", unit: "€", min: 0, max: 1_000_000, month: true, optional: true, tip: "Vide : montant repris du salaire de l'an dernier." },
];
const INFLATION: Row[] = [
  { type: "inflation", target: null, label: "Inflation générale", unit: "%", min: -10, max: 30 },
  ...PILLARS.map((p): Row => ({ type: "inflation_pillar", target: p, label: PILLAR_LABEL[p], unit: "%", min: -10, max: 50, optional: true, tip: "Vide : inflation générale." })),
];
const categoryRow = (name: string): Row => ({ type: "inflation_category", target: name, label: name, unit: "%", min: -50, max: 200, optional: true, removable: true, tip: "Vide : inflation du pilier, sinon générale." });
/** Catégories de l'inflation par catégorie : celles qui ont une hypothèse enregistrée, puis celles ajoutées (sans doublon). */
export function categoryTargets(list: Pick<Driver, "type" | "target">[], added: string[]): string[] {
  return Array.from(new Set([...list.filter((d) => d.type === "inflation_category" && d.target).map((d) => d.target as string), ...added]));
}

function useVariableCategories() {
  const [cats, setCats] = useState<string[] | null>(null);
  useEffect(() => {
    getJson<{ name: string; group: string; archived?: boolean }[]>("/api/categories")
      .then((c) => setCats(c.filter((x) => x.group === "variables" && !x.archived).map((x) => x.name).sort((a, b) => a.localeCompare(b, "fr"))))
      .catch(() => setCats([]));
  }, []);
  return cats;
}

const find = (list: DriverRow[], r: Row, year: number) => list.find((d) => d.type === r.type && d.year === year && (d.target ?? null) === r.target);

export default function PlanDrivers({ data, years, onSave }: { data: DriversResponse; years: number[]; onSave: (list: Driver[]) => void }) {
  const list = data.drivers;
  const edit = (r: Row, year: number, patch: { value?: number | null; month?: number | null }) => onSave(setDriver(list, { type: r.type, year, target: r.target }, patch, r.optional));
  const refs = data.references;
  const cats = useVariableCategories();
  const [added, setAdded] = useState<string[]>([]);
  const targets = useMemo(() => categoryTargets(list, added), [list, added]);
  const inflationRows = useMemo(() => [...INFLATION, ...targets.map(categoryRow)], [targets]);
  const remove = (r: Row) => { setAdded((a) => a.filter((x) => x !== r.target)); onSave(list.filter((d) => !(d.type === "inflation_category" && d.target === r.target))); };
  const choices = (cats ?? []).filter((c) => !targets.includes(c));
  return (
    <>
      <section className="form-section">
        <div className="form-section-head"><h2 className="text-sm font-semibold text-ink">Salaire</h2>
          {refs && <span className="text-caption text-muted">Indexation<InfoTip text={refs.wageIndexationHint} /></span>}</div>
        <Grid rows={SALARY} years={years} list={list} edit={edit} extra={refs ? (year) => {
          const h = refs.healthIndex.find((v) => v.year === year);
          return h?.value != null ? <span className="text-caption text-muted">Indice santé {formatPct(h.value, 1)}</span> : null;
        } : undefined} />
        {refs && <div className="md:col-start-2"><SourceNote source={sourceOf(refs.healthIndex[0])} checked={refs.healthIndex[0]?.checkedDate} /></div>}
      </section>
      <section className="form-section">
        <div className="form-section-head"><h2 className="text-sm font-semibold text-ink">Inflation</h2>
          {refs?.inflationActual.value == null && <span className="text-caption text-muted">Inflation 2026 constatée : à compléter<InfoTip text={refs?.inflationActual.hint} /></span>}</div>
        <Grid rows={inflationRows} years={years} list={list} edit={edit} onRemove={remove} known={cats} />
        {choices.length > 0 && (
          <div className="md:col-start-2">
            <select aria-label="Ajouter une catégorie" className={`${fieldBase} px-2 py-1 text-small`} value="" onChange={(e) => { const v = e.target.value; if (v) setAdded((a) => [...a, v]); }}>
              <option value="">Ajouter une catégorie…</option>
              {choices.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        )}
      </section>
    </>
  );
}
const sourceOf = (v?: { sourceLabel: string | null; sourceUrl: string | null; sourceDate: string | null }) =>
  v?.sourceLabel && v.sourceDate ? { label: v.sourceLabel, url: v.sourceUrl ?? undefined, date: v.sourceDate } : null;

function Grid({ rows, years, list, edit, extra, onRemove, known }: { rows: Row[]; years: number[]; list: DriverRow[]; edit: (r: Row, y: number, p: { value?: number | null; month?: number | null }) => void;
  extra?: (y: number) => React.ReactNode; onRemove?: (r: Row) => void; known?: string[] | null }) {
  // Sources des valeurs externes affichées (une fois par source), avec les années concernées
  const sourced = list.filter((d) => d.source && years.includes(d.year) && rows.some((r) => r.type === d.type && r.target === (d.target ?? null)));
  const sources = Array.from(new Map(sourced.map((d) => [`${d.source!.label}|${d.source!.date}`, { s: d.source!, checked: d.checkedDate, years: sourced.filter((x) => x.source?.label === d.source!.label && x.source?.date === d.source!.date).map((x) => x.year) }])).values());
  return (
    <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 space-y-1">
      <table className="text-small">
        <thead><tr className="text-caption text-muted"><th scope="col" className="text-left font-normal pr-4 sticky left-0 bg-surface">Hypothèse</th>
          {years.map((y) => <th key={y} scope="col" className="text-right font-normal px-2 tabular-nums">{y}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <Fragment key={`${r.type}|${r.target ?? ""}`}>
              <tr className="border-t border-line">
                <th scope="row" className="text-left font-normal pr-4 py-1.5 sticky left-0 bg-surface whitespace-nowrap">{r.label}{r.tip && <InfoTip text={r.tip} />}
                  {r.removable && known && r.target && !known.includes(r.target) && <span className="ml-1.5 text-caption text-warning">Catégorie introuvable</span>}
                  {r.removable && onRemove && <button type="button" onClick={() => onRemove(r)} aria-label={`Retirer ${r.label}`} className="ml-2 text-caption text-muted hover:text-ink underline underline-offset-2">Retirer</button>}</th>
                {years.map((y) => { const d = find(list, r, y); return (
                  <td key={y} className="px-2 py-1.5 text-right align-top">
                    <OptNumber label={`${r.label} ${y}`} value={d?.value ?? null} unit={r.unit} min={r.min} max={r.max} onCommit={(v) => edit(r, y, { value: v })} placeholder={r.optional ? "—" : "à compléter"} />
                    {!r.optional && d?.value == null && <div className="mt-0.5"><StatusBadge status="missing" /></div>}
                  </td>); })}
              </tr>
              {r.month && (
                <tr><th scope="row" className="text-left font-normal pr-4 pb-1.5 pl-3 text-muted sticky left-0 bg-surface">Mois</th>
                  {years.map((y) => <td key={y} className="px-2 pb-1.5 text-right"><MonthSelect allowEmpty label={`${r.label} ${y} : mois`} value={find(list, r, y)?.month ?? null} onChange={(m) => edit(r, y, { month: m })} /></td>)}</tr>
              )}
            </Fragment>
          ))}
          {extra && <tr><td className="sticky left-0 bg-surface" />{years.map((y) => <td key={y} className="px-2 text-right">{extra(y)}</td>)}</tr>}
        </tbody>
      </table>
      {sources.map(({ s, checked, years: ys }) => <div key={`${s.label}|${s.date}`}><span className="text-caption text-muted tabular-nums">{Array.from(new Set(ys)).join(", ")} : </span><SourceNote source={s} checked={checked} /></div>)}
    </div>
  );
}
