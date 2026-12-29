"use client";
// Événements de vie au-dessus des années du plan (« Naissance 2028 », « Achat maison 2029 ») : ajout, modification,
// suppression. Effet sur des lignes : début (nouvelle ligne ou ligne existante), arrêt, changement (€/mois ou %).
// Chaque année suivante est recalculée automatiquement (moteur du plan).
import { useState } from "react";
import { monthLabel } from "@/components/fplan/parts";
import Button from "@/components/ui/Button";
import CurrencyInput from "@/components/ui/CurrencyInput";
import { useConfirm } from "@/components/ui/Dialog";
import Drawer from "@/components/ui/Drawer";
import { fieldBase, inputClass } from "@/components/ui/Field";
import MonthYearPicker from "@/components/ui/MonthYearPicker";
import type { Group, LifeEvent, LifeEventEffect, PlanLine } from "@/lib/fplan/types";
import { GROUP_LABEL } from "@/lib/plan/grid";

type Draft = { id?: string; label: string; year: number; month: number; effects: LifeEventEffect[] };
const KIND_LABEL: Record<LifeEventEffect["kind"], string> = { start: "Début", stop: "Arrêt", change: "Changement" };
const sel = `${fieldBase} px-2 py-1.5 text-small`;
const slug = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 60) || "ligne";

export default function EventsTimeline({ events, years, lines, readOnly, onAdd, onUpdate, onRemove }: {
  events: LifeEvent[]; years: number[]; lines: PlanLine[]; readOnly: boolean;
  onAdd: (e: Omit<LifeEvent, "id">) => Promise<unknown>; onUpdate: (id: string, e: Omit<LifeEvent, "id">) => Promise<unknown>; onRemove: (id: string) => Promise<unknown>;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const confirm = useConfirm();
  const byYear = (y: number) => events.filter((e) => Number(e.date.slice(0, 4)) === y);
  const open = (e?: LifeEvent) => setDraft(e ? { id: e.id, label: e.label, year: Number(e.date.slice(0, 4)), month: Number(e.date.slice(5, 7)), effects: e.effects }
    : { label: "", year: years[0], month: 1, effects: [] });
  return (
    <section aria-label="Événements de vie" className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-small font-semibold text-ink">Événements de vie</h2>
        {!readOnly && <Button size="sm" variant="ghost" onClick={() => open()}>Ajouter</Button>}
      </div>
      <ol className="plan-timeline" style={{ gridTemplateColumns: `repeat(${years.length}, minmax(0, 1fr))` }}>
        {years.map((y) => (
          <li key={y} className="border-l border-line first:border-l-0 px-2 pb-2 min-h-[3rem]">
            <span className="text-caption text-muted tabular-nums">{y}</span>
            <ul className="mt-1 space-y-1">
              {byYear(y).map((e) => (
                <li key={e.id}>
                  <button type="button" disabled={readOnly} onClick={() => open(e)} className="text-left text-caption text-ink border border-line rounded px-1.5 py-0.5 hover:bg-gray-50 max-w-full truncate">
                    {e.label} <span className="text-muted">{monthLabel(e.date).split(" ")[0]}</span>
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {draft && <EventDrawer draft={draft} lines={lines} years={years} onClose={() => setDraft(null)}
        onSave={async (d) => {
          const body = { label: d.label.trim(), date: `${d.year}-${String(d.month).padStart(2, "0")}`, effects: d.effects };
          const ok = d.id ? await onUpdate(d.id, body) : await onAdd(body); if (ok) setDraft(null);
        }}
        onDelete={draft.id ? async () => { if (await confirm({ title: "Supprimer l'événement ?", confirmLabel: "Supprimer", danger: true })) { await onRemove(draft.id!); setDraft(null); } } : undefined} />}
    </section>
  );
}

function EventDrawer({ draft, lines, years, onClose, onSave, onDelete }: { draft: Draft; lines: PlanLine[]; years: number[]; onClose: () => void; onSave: (d: Draft) => void; onDelete?: () => void }) {
  const [d, setD] = useState(draft);
  const set = (i: number, p: Partial<LifeEventEffect>) => setD((x) => ({ ...x, effects: x.effects.map((e, j) => (j === i ? { ...e, ...p } as LifeEventEffect : e)) }));
  const leaves = lines.filter((l) => !lines.some((c) => c.parent === l.key) && !l.key.endsWith(":gross"));
  const valid = d.label.trim() && d.effects.every((e) => e.kind === "stop" || e.amountPerMonth != null || e.pct != null);
  return (
    <Drawer open title={draft.id ? "Événement" : "Nouvel événement"} onClose={onClose}
      footer={<>{onDelete && <Button variant="ghost" onClick={onDelete}>Supprimer</Button>}<Button variant="primary" disabled={!valid} onClick={() => onSave(d)}>Enregistrer</Button></>}>
      <div className="space-y-4">
        <label className="block"><span className="text-small text-ink">Libellé</span><input className={inputClass} maxLength={120} value={d.label} onChange={(e) => setD({ ...d, label: e.target.value })} /></label>
        <div><span className="block text-small text-ink mb-1">Mois</span><MonthYearPicker year={d.year} month={d.month} maxYear={years[years.length - 1]} onChange={(year, month) => setD({ ...d, year, month })} /></div>
        <fieldset className="space-y-3">
          <legend className="text-small text-ink">Effets</legend>
          {d.effects.map((e, i) => {
            const isNew = typeof e.line !== "string"; const nl = isNew ? (e.line as { newLine: PlanLine }).newLine : null;
            return (
              <div key={i} className="border-t border-line pt-3 space-y-2">
                <div className="flex flex-wrap gap-2">
                  <select aria-label="Type d'effet" className={sel} value={e.kind} onChange={(x) => set(i, { kind: x.target.value as LifeEventEffect["kind"] })}>
                    {(Object.keys(KIND_LABEL) as LifeEventEffect["kind"][]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>
                  <select aria-label="Ligne" className={`${sel} flex-1 min-w-0`} value={isNew ? "__new" : (e.line as string)}
                    onChange={(x) => set(i, { line: x.target.value === "__new" ? { newLine: newLine(d.label || "Nouvelle ligne", "variables") } : x.target.value })}>
                    <option value="__new">Nouvelle ligne…</option>
                    {leaves.map((l) => <option key={l.key} value={l.key}>{GROUP_LABEL[l.group]} · {l.label}</option>)}
                  </select>
                  <Button size="sm" variant="ghost" aria-label="Retirer l'effet" onClick={() => setD({ ...d, effects: d.effects.filter((_, j) => j !== i) })}>Retirer</Button>
                </div>
                {nl && (
                  <div className="flex flex-wrap gap-2">
                    <input aria-label="Libellé de la ligne" className={`${inputClass} flex-1`} maxLength={120} value={nl.label} onChange={(x) => set(i, { line: { newLine: { ...nl, label: x.target.value, key: `${nl.key.split(":").slice(0, 2).join(":")}:${slug(x.target.value)}` } } })} />
                    <select aria-label="Groupe" className={sel} value={nl.group} onChange={(x) => set(i, { line: { newLine: newLine(nl.label, x.target.value as Group) } })}>
                      {(["revenus", "fixes", "variables"] as Group[]).map((g) => <option key={g} value={g}>{GROUP_LABEL[g]}</option>)}</select>
                  </div>
                )}
                {e.kind !== "stop" && (
                  <div className="grid grid-cols-2 gap-2">
                    <CurrencyInput quiet label="Par mois" value={e.amountPerMonth ?? null} onChange={(v) => set(i, { amountPerMonth: v ?? undefined, ...(v != null ? { pct: undefined } : {}) })} />
                    {e.kind === "change" && !isNew && <label className="block"><span className="text-small text-ink">ou %</span>
                      <input inputMode="decimal" className={inputClass} value={e.pct ?? ""} onChange={(x) => { const v = x.target.value.replace(",", "."); const n = v === "" ? undefined : Number(v); set(i, { pct: Number.isFinite(n as number) ? n : undefined, ...(n != null ? { amountPerMonth: undefined } : {}) }); }} /></label>}
                  </div>
                )}
              </div>
            );
          })}
          <Button size="sm" variant="secondary" onClick={() => setD({ ...d, effects: [...d.effects, { line: { newLine: newLine(d.label || "Nouvelle ligne", "variables") }, kind: "start" }] })}>Ajouter un effet</Button>
        </fieldset>
      </div>
    </Drawer>
  );
}
function newLine(label: string, group: Group): PlanLine {
  const prefix = group === "revenus" ? "rev" : group === "fixes" ? "fix" : "var";
  return { key: `${prefix}:event:${slug(label)}`, group, label: label.slice(0, 120), pillar: group === "variables" ? null : undefined, method: "manual", phasing: { kind: "even" }, source: { kind: "manual" } };
}
