"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Note } from "@/components/help/Help";
import { KindBadge } from "@/components/tax/TaxLines";
import type { TaxSheet } from "@/components/tax/useTaxSheet";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import CurrencyInput from "@/components/ui/CurrencyInput";
import { fieldBase, inputClass } from "@/components/ui/Field";
import Masked from "@/components/ui/Masked";
import { errorOf, sendJson, useResource } from "@/lib/api";
import { formatPct, formatPt } from "@/lib/format";
import { msg } from "@/lib/i18n/tax";
import { withLinkedData } from "@/lib/tax/appData";
import { computeTax, type TaxResult } from "@/lib/tax/engine";
import { applyScenario, SCENARIO_KINDS, type Scenario, type ScenarioKind } from "@/lib/tax/scenarios";

type Saved = { id: string; name: string; scenario: Scenario };
const blank = (kind: ScenarioKind, amount: number | null = null): Scenario => ({ kind, amount, partnerGross: null, municipalRate: null, carBenefit: null, cadastralIncome: null });
const AMOUNT_LABEL: Partial<Record<ScenarioKind, string>> = { raise: "Augmentation brute annuelle", bonus: "Prime brute", home: "Intérêts d'emprunt payés sur l'année", pension: "Versement supplémentaire", sale: "Plus-value réalisée" };

export default function TaxScenarios({ t, year }: { t: TaxSheet; year: number }) {
  const sp = useSearchParams() ?? new URLSearchParams();
  const initKind = (sp.get("type") as ScenarioKind) in SCENARIO_KINDS ? (sp.get("type") as ScenarioKind) : "raise";
  const [draft, setDraft] = useState<Scenario>(blank(initKind, sp.get("montant") ? Number(sp.get("montant")) : null));
  const [name, setName] = useState("");
  const { data: saved, reload: load } = useResource<Saved[]>(`/api/tax/scenarios?annee=${year}`, []);
  const [err, setErr] = useState<string | null>(null);

  const run = (s: Scenario): { r: TaxResult; notes: string[] } => {
    const a = applyScenario(t.profile!, t.app!, s, year);
    return { r: computeTax(withLinkedData(a.profile, a.app).profile, t.params, year, a.app), notes: a.notes };
  };
  const current = t.result!;
  const preview = useMemo(() => run(draft), [draft, t.profile, t.app, t.params]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = [{ name: "Actuel", r: current, kind: "estimation" as const }, { name: "Scénario en cours", r: preview.r, kind: "scenario" as const }, ...saved.map((s) => ({ name: s.name, r: run(s.scenario).r, kind: "scenario" as const, id: s.id }))];

  async function saveScenario() {
    setErr(null);
    const r = await sendJson("/api/tax/scenarios", "POST", { incomeYear: year, name: name.trim() || SCENARIO_KINDS[draft.kind], scenario: draft });
    if (!r.ok) { setErr(await errorOf(r, "Enregistrement impossible")); return; }
    setName(""); load();
  }
  async function remove(id: string) { await sendJson(`/api/tax/scenarios/${id}`, "DELETE"); load(); }

  const set = (patch: Partial<Scenario>) => setDraft({ ...draft, ...patch });
  const rows: { label: string; v: (r: TaxResult) => number | null; pct?: boolean }[] = [
    { label: msg("tax.taxScenarios.impot_des_personnes_physiques"), v: (r) => r.ipp.total },
    { label: msg("tax.taxScenarios.total_impots_et_prelevements"), v: (r) => r.totalBurden },
    { label: msg("tax.taxScenarios.revenu_disponible_net"), v: (r) => r.netDisposable },
    { label: msg("tax.taxScenarios.taux_marginal"), v: (r) => r.marginalRate, pct: true },
    { label: msg("tax.taxScenarios.remboursement_ou_supplement"), v: (r) => r.ipp.result },
  ];

  return (
    <div className="space-y-8">
      <Note>{msg("tax.taxScenarios.les_scenarios_modifient_une")}<KindBadge kind="scenario" />.</Note>
      <section className="card p-5 space-y-4">
        <h2 className="text-h3 text-ink">{msg("tax.taxScenarios.et_si")}</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <label className="text-small text-muted block">{msg("tax.taxScenarios.situation")}
            <select className={`mt-1 ${inputClass}`} value={draft.kind} onChange={(e) => setDraft(blank(e.target.value as ScenarioKind))}>
              {Object.entries(SCENARIO_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          {AMOUNT_LABEL[draft.kind] && <CurrencyInput label={AMOUNT_LABEL[draft.kind]!} value={draft.amount} onChange={(v) => set({ amount: v })} />}
          {draft.kind === "marriage" && <CurrencyInput label={msg("tax.taxScenarios.remuneration_brute_du_partenaire")} value={draft.partnerGross} onChange={(v) => set({ partnerGross: v })} hint={msg("tax.taxScenarios.vide_sans_revenu_professionnel")} />}
          {draft.kind === "car" && <CurrencyInput label={msg("tax.taxScenarios.avantage_de_toute_nature")} value={draft.carBenefit} onChange={(v) => set({ carBenefit: v })} hint={msg("tax.taxScenarios.calculez_le_dans_le")} />}
          {draft.kind === "home" && <CurrencyInput label={msg("tax.taxScenarios.revenu_cadastral_non_indexe")} value={draft.cadastralIncome} onChange={(v) => set({ cadastralIncome: v })} />}
          {draft.kind === "move" && (
            <label className="text-small text-muted block">{msg("tax.taxScenarios.taux_additionnel_de_la")}
              <input type="number" step="0.1" min="0" max="20" className={`mt-1 ${inputClass}`} value={draft.municipalRate ?? ""} onChange={(e) => set({ municipalRate: e.target.value === "" ? null : Number(e.target.value) })} />
            </label>
          )}
        </div>
        {preview.notes.length > 0 && <ul className="text-caption text-muted list-disc pl-5">{preview.notes.map((n, i) => <li key={i}><Masked text={n} /></li>)}</ul>}
        <div className="flex flex-wrap gap-2 items-end">
          <label className="text-small text-muted">{msg("tax.debtsClient.nom")}
            <input className={`${fieldBase} mt-1 block px-2.5 py-1.5 text-ink`} value={name} maxLength={60} placeholder={SCENARIO_KINDS[draft.kind]} onChange={(e) => setName(e.target.value)} />
          </label>
          <Button variant="primary" onClick={saveScenario}>{msg("tax.taxScenarios.enregistrer_le_scenario")}</Button>
          {(draft.kind === "pension") && <Link href="/projeter/simulateur?mode=probabiliste" className="text-small text-accent-strong underline-offset-2 hover:underline">{msg("tax.taxScenarios.effet_a_long_terme")}</Link>}
        </div>
        {err && <p className="text-small text-negative" role="alert">{err}</p>}
      </section>

      <section className="overflow-x-auto">
        <table className="w-full text-small min-w-[520px]">
          <caption className="sr-only">{msg("tax.taxScenarios.comparaison_des_scenarios")}</caption>
          <thead><tr className="border-b border-line">
            <th className="text-left font-normal text-muted py-2">{msg("tax.taxScenarios.indicateur")}</th>
            {cols.map((c, i) => <th key={i} className="text-right font-medium py-2 px-2"><span className="block">{c.name}</span><KindBadge kind={c.kind} />{"id" in c && c.id && <button onClick={() => remove(c.id!)} className="block ml-auto text-caption text-muted hover:text-negative mt-1">{msg("tax.debtsClient.supprimer")}</button>}</th>)}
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
                      {v == null ? <span className="text-muted">{msg("tax.kpi.non_disponible_2")}</span> : row.pct ? formatPct(v) : <Amount value={v} digits={0} />}
                      {d != null && Math.abs(d) >= (row.pct ? 0.05 : 1) && <span className="block text-caption text-muted">{row.pct ? formatPt(d) : <>{d > 0 ? "+" : "−"}<Amount value={Math.abs(d)} digits={0} /></>}</span>}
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
