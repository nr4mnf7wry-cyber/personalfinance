"use client";

import Masked from "@/components/ui/Masked";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import Button from "@/components/ui/Button";
import CurrencyInput from "@/components/ui/CurrencyInput";
import { Money } from "@/components/BlurToggle";
import { formatPct, formatPt } from "@/lib/format";
import { computeTax, type TaxResult } from "@/lib/taxEngine";
import { applyScenario, SCENARIO_KINDS, type Scenario, type ScenarioKind } from "@/lib/taxScenarios";
import { withLinkedData } from "@/lib/taxAppData";
import { KindBadge } from "./TaxLines";
import type { TaxSheet } from "./useTaxSheet";

type Saved = { id: string; name: string; scenario: Scenario };
const blank = (kind: ScenarioKind, amount: number | null = null): Scenario => ({ kind, amount, partnerGross: null, municipalRate: null, carBenefit: null, cadastralIncome: null });
const AMOUNT_LABEL: Partial<Record<ScenarioKind, string>> = { raise: "Augmentation brute annuelle", bonus: "Prime brute", home: "Intérêts d'emprunt payés sur l'année", pension: "Versement supplémentaire", sale: "Plus-value réalisée" };

export default function TaxScenarios({ t, year }: { t: TaxSheet; year: number }) {
  const sp = useSearchParams() ?? new URLSearchParams();
  const initKind = (sp.get("type") as ScenarioKind) in SCENARIO_KINDS ? (sp.get("type") as ScenarioKind) : "raise";
  const [draft, setDraft] = useState<Scenario>(blank(initKind, sp.get("montant") ? Number(sp.get("montant")) : null));
  const [name, setName] = useState("");
  const [saved, setSaved] = useState<Saved[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const load = () => fetch(`/api/tax/scenarios?annee=${year}`).then((r) => (r.ok ? r.json() : [])).then(setSaved).catch(() => {});
  useEffect(() => { load(); }, [year]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = (s: Scenario): { r: TaxResult; notes: string[] } => {
    const a = applyScenario(t.profile!, t.app!, s, year);
    return { r: computeTax(withLinkedData(a.profile, a.app).profile, t.params, year, a.app), notes: a.notes };
  };
  const current = t.result!;
  const preview = useMemo(() => run(draft), [draft, t.profile, t.app, t.params]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = [{ name: "Actuel", r: current, kind: "estimation" as const }, { name: "Scénario en cours", r: preview.r, kind: "scenario" as const }, ...saved.map((s) => ({ name: s.name, r: run(s.scenario).r, kind: "scenario" as const, id: s.id }))];

  async function saveScenario() {
    setErr(null);
    const r = await fetch("/api/tax/scenarios", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ incomeYear: year, name: name.trim() || SCENARIO_KINDS[draft.kind], scenario: draft }) });
    if (!r.ok) { setErr((await r.json().catch(() => null))?.error ?? "Enregistrement impossible"); return; }
    setName(""); load();
  }
  async function remove(id: string) { await fetch(`/api/tax/scenarios/${id}`, { method: "DELETE" }); load(); }

  const set = (patch: Partial<Scenario>) => setDraft({ ...draft, ...patch });
  const rows: { label: string; v: (r: TaxResult) => number | null; pct?: boolean }[] = [
    { label: "Impôt des personnes physiques", v: (r) => r.ipp.total },
    { label: "Total impôts et prélèvements", v: (r) => r.totalBurden },
    { label: "Revenu disponible net", v: (r) => r.netDisposable },
    { label: "Taux marginal", v: (r) => r.marginalRate, pct: true },
    { label: "Remboursement (−) ou supplément (+)", v: (r) => r.ipp.result },
  ];

  return (
    <div className="space-y-8">
      <p className="text-caption text-muted">Les scénarios modifient une copie de votre profil : vos données réelles ne changent pas. Résultats marqués <KindBadge kind="scenario" />.</p>
      <section className="card p-5 space-y-4">
        <h2 className="text-h3 text-ink">Et si…</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <label className="text-small text-muted block">Situation
            <select className="mt-1 w-full text-sm border border-gray-300 rounded-lg px-2.5 py-2 bg-surface text-ink" value={draft.kind} onChange={(e) => setDraft(blank(e.target.value as ScenarioKind))}>
              {Object.entries(SCENARIO_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          {AMOUNT_LABEL[draft.kind] && <CurrencyInput label={AMOUNT_LABEL[draft.kind]!} value={draft.amount} onChange={(v) => set({ amount: v })} />}
          {draft.kind === "marriage" && <CurrencyInput label="Rémunération brute du partenaire" value={draft.partnerGross} onChange={(v) => set({ partnerGross: v })} hint="Vide = sans revenu professionnel" />}
          {draft.kind === "car" && <CurrencyInput label="Avantage de toute nature annuel" value={draft.carBenefit} onChange={(v) => set({ carBenefit: v })} hint="Calculez-le dans le profil (étape Revenus)" />}
          {draft.kind === "home" && <CurrencyInput label="Revenu cadastral (non indexé)" value={draft.cadastralIncome} onChange={(v) => set({ cadastralIncome: v })} />}
          {draft.kind === "move" && (
            <label className="text-small text-muted block">Taux additionnel de la nouvelle commune (%)
              <input type="number" step="0.1" min="0" max="20" className="mt-1 w-full text-sm border border-gray-300 rounded-lg px-2.5 py-2 bg-surface text-ink" value={draft.municipalRate ?? ""} onChange={(e) => set({ municipalRate: e.target.value === "" ? null : Number(e.target.value) })} />
            </label>
          )}
        </div>
        {preview.notes.length > 0 && <ul className="text-caption text-muted list-disc pl-5">{preview.notes.map((n, i) => <li key={i}><Masked text={n} /></li>)}</ul>}
        <div className="flex flex-wrap gap-2 items-end">
          <label className="text-small text-muted">Nom
            <input className="mt-1 block text-sm border border-gray-300 rounded-lg px-2.5 py-1.5 bg-surface text-ink" value={name} maxLength={60} placeholder={SCENARIO_KINDS[draft.kind]} onChange={(e) => setName(e.target.value)} />
          </label>
          <Button variant="primary" onClick={saveScenario}>Enregistrer le scénario</Button>
          {(draft.kind === "pension") && <Link href="/projeter/simulateur?mode=probabiliste" className="text-small text-accent-strong underline-offset-2 hover:underline">Effet à long terme (simulateur, taxe anticipative) →</Link>}
        </div>
        {err && <p className="text-small text-negative" role="alert">{err}</p>}
      </section>

      <section className="overflow-x-auto">
        <table className="w-full text-small min-w-[520px]">
          <caption className="sr-only">Comparaison des scénarios</caption>
          <thead><tr className="border-b border-line">
            <th className="text-left font-normal text-muted py-2">Indicateur</th>
            {cols.map((c, i) => <th key={i} className="text-right font-medium py-2 px-2"><span className="block">{c.name}</span><KindBadge kind={c.kind} />{"id" in c && c.id && <button onClick={() => remove(c.id!)} className="block ml-auto text-caption text-muted hover:text-negative mt-1">Supprimer</button>}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => (
              <tr key={row.label}>
                <td className="py-2 text-muted">{row.label}</td>
                {cols.map((c, i) => {
                  const v = row.v(c.r), base = row.v(current);
                  const d = v != null && base != null && i > 0 ? v - base : null;
                  return (
                    <td key={i} className="py-2 px-2 text-right tabular-nums">
                      {v == null ? <span className="text-muted">non disponible</span> : row.pct ? formatPct(v) : <Money value={v} digits={0} />}
                      {d != null && Math.abs(d) >= (row.pct ? 0.05 : 1) && <span className="block text-caption text-muted">{row.pct ? formatPt(d) : <>{d > 0 ? "+" : "−"}<Money value={Math.abs(d)} digits={0} /></>}</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
