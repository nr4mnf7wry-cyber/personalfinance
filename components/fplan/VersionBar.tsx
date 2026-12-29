"use client";
// Versions du plan : choix de la version affichée (plan actif, re-forecasts, brouillons, archives — lecture seule hors
// brouillon) et enregistrement d'une version avec ses contrôles. Erreurs bloquantes → liste + « Enregistrer quand même ».
import clsx from "clsx";
import { useState } from "react";
import Button from "@/components/ui/Button";
import Drawer from "@/components/ui/Drawer";
import { fieldBase, inputClass } from "@/components/ui/Field";
import type { CheckItem, VersionStatus, VersionSummary } from "@/lib/hooks/usePlanData";

export const WORKING = "working";
const STATUS: Record<VersionStatus, string> = { active: "active", draft: "brouillon", archived: "archivée" };

export function VersionPicker({ versions, value, onChange }: { versions: VersionSummary[]; value: string; onChange: (id: string) => void }) {
  const groups: [string, VersionSummary[]][] = [
    ["Plan", versions.filter((v) => v.type === "plan" && v.status !== "draft")], ["Re-forecasts", versions.filter((v) => v.type === "reforecast" && v.status !== "draft")],
    ["Brouillons", versions.filter((v) => v.status === "draft")],
  ];
  return (
    <select aria-label="Version" className={`${fieldBase} px-2 py-1.5 text-small max-w-[16rem]`} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value={WORKING}>Plan en cours</option>
      {groups.filter(([, l]) => l.length).map(([label, l]) => (
        <optgroup key={label} label={label}>{l.map((v) => <option key={v.id} value={v.id}>{v.label} · {STATUS[v.status]}</option>)}</optgroup>
      ))}
    </select>
  );
}

export type SaveRequest = { label: string; activate: boolean; acknowledge?: boolean };
export function SaveDrawer({ open, defaultLabel, checks, defaultActivate, onClose, onSave }: {
  open: boolean; defaultLabel: string; checks: CheckItem[]; defaultActivate: boolean; onClose: () => void;
  onSave: (r: SaveRequest) => Promise<{ ok: boolean; blocked?: CheckItem[] }>;
}) {
  const [label, setLabel] = useState(defaultLabel);
  const [blocked, setBlocked] = useState<{ list: CheckItem[]; activate: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const errors = checks.filter((c) => c.level === "error"); const warnings = checks.filter((c) => c.level === "warning");
  const save = async (activate: boolean, acknowledge?: boolean) => {
    setSaving(true);
    const r = await onSave({ label: label.trim() || defaultLabel, activate, acknowledge });
    setSaving(false);
    if (r.ok) { setBlocked(null); onClose(); } else if (r.blocked?.length) setBlocked({ list: r.blocked, activate });
  };
  if (!open) return null;
  return (
    <Drawer open title="Enregistrer une version" onClose={onClose}
      footer={blocked ? <>
        <Button variant="ghost" onClick={() => setBlocked(null)}>Revenir</Button>
        <Button variant="danger" disabled={saving} onClick={() => save(blocked.activate, true)}>Enregistrer quand même</Button>
      </> : <>
        <Button variant={defaultActivate ? "secondary" : "primary"} disabled={saving} onClick={() => save(false)}>Enregistrer comme brouillon</Button>
        <Button variant={defaultActivate ? "primary" : "secondary"} disabled={saving} onClick={() => save(true)}>Enregistrer et activer</Button>
      </>}>
      <div className="space-y-4">
        <label className="block"><span className="text-small text-ink">Nom</span><input className={inputClass} maxLength={120} value={label} onChange={(e) => setLabel(e.target.value)} /></label>
        {blocked ? <CheckList title="Contrôles bloquants" items={blocked.list} />
          : <>
            {errors.length > 0 && <CheckList title="Erreurs" items={errors} />}
            {warnings.length > 0 && <details><summary className="cursor-pointer text-small text-ink">Avertissements · {warnings.length}</summary><CheckList items={warnings} /></details>}
            {!checks.length && <p className="text-small text-muted">Aucun contrôle en défaut</p>}
          </>}
      </div>
    </Drawer>
  );
}
export function CheckList({ title, items }: { title?: string; items: CheckItem[] }) {
  return (
    <div className="space-y-1">
      {title && <h3 className="text-small font-semibold text-ink">{title}</h3>}
      <ul className="divide-y divide-line border-y border-line">
        {items.slice(0, 60).map((c, i) => <li key={i} className={clsx("py-1.5 text-small", c.level === "error" ? "text-negative" : "text-gray-700")}>{c.message}</li>)}
        {items.length > 60 && <li className="py-1.5 text-caption text-muted">+ {items.length - 60}</li>}
      </ul>
    </div>
  );
}
