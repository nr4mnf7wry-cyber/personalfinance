"use client";
// Champs des hypothèses de planification : nombre facultatif (vide = « à compléter », jamais 0) et mois.
import { useEffect, useState } from "react";
import { fieldBase } from "@/components/ui/Field";
import { MONTH_SHORT } from "@/lib/budget/categories";
import { formatDate } from "@/lib/format";

const num = `${fieldBase} w-20 px-2 py-1 text-right tabular-nums`;

/** Nombre facultatif : vide → null. Virgule ou point. Hors bornes → valeur précédente rétablie. */
export function OptNumber({ value, onCommit, label, min, max, unit, placeholder = "—" }: {
  value: number | null; onCommit: (v: number | null) => void; label: string; min: number; max: number; unit?: string; placeholder?: string;
}) {
  const show = (v: number | null) => (v == null ? "" : String(v).replace(".", ","));
  const [v, setV] = useState(show(value)); useEffect(() => setV(show(value)), [value]);
  const commit = () => {
    const t = v.trim().replace(/\s/g, "").replace(",", ".");
    if (t === "") { if (value !== null) onCommit(null); return; }
    const n = Number(t);
    if (Number.isFinite(n) && n >= min && n <= max) { const r = Math.round(n * 100) / 100; if (r !== value) onCommit(r); } else setV(show(value));
  };
  return (
    <span className="inline-flex items-center gap-1">
      <input aria-label={label} inputMode="decimal" className={num} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }} />
      {unit && <span className="text-muted text-small">{unit}</span>}
    </span>
  );
}

export function MonthSelect({ value, onChange, label, allowEmpty = false }: { value: number | null; onChange: (m: number | null) => void; label: string; allowEmpty?: boolean }) {
  return (
    <select aria-label={label} className={`${fieldBase} px-2 py-1`} value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}>
      {allowEmpty && <option value="">—</option>}
      {MONTH_SHORT.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
    </select>
  );
}

/** Source d'une valeur externe : libellé, date de publication, lien. */
export function SourceNote({ source, checked }: { source: { label: string; url?: string; date: string } | null | undefined; checked?: string }) {
  if (!source) return null;
  return (
    <span className="text-caption text-muted">
      {source.url ? <a href={source.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ink">{source.label}</a> : source.label}
      {` · ${formatDate(source.date)}`}{checked ? ` · vérifié le ${formatDate(checked)}` : ""}
    </span>
  );
}
