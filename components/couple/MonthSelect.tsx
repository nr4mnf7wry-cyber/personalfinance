"use client";
// Premier mois commun : un mois passé, le mois en cours ou (avant la fusion) un mois à venir.
import { inputClass } from "@/components/ui/Field";
import { MONTH_LABELS } from "@/lib/budget/categories";
import { localToday } from "@/lib/dates";

export const thisMonth = () => localToday().slice(0, 7);
export default function MonthSelect({ id, value, onChange, future = false, label }: { id: string; value: string; onChange: (v: string) => void; future?: boolean; label: string }) {
  const now = thisMonth(), Y = Number(now.slice(0, 4)); const years = Array.from({ length: future ? 13 : 11 }, (_, i) => Y + (future ? 2 : 0) - i);
  return (
    <div><label htmlFor={id} className="text-small text-muted block mb-1">{label}</label>
      <select id={id} className={`${inputClass} w-auto min-w-[14rem]`} value={value} onChange={(e) => onChange(e.target.value)}>
        {years.map((y) => <optgroup key={y} label={String(y)}>{MONTH_LABELS.map((m, i) => `${y}-${String(i + 1).padStart(2, "0")}`).filter((ym) => future || ym <= now).map((ym) => <option key={ym} value={ym}>{MONTH_LABELS[Number(ym.slice(5)) - 1]} {y}{ym === now ? " (ce mois-ci)" : ""}</option>)}</optgroup>)}
      </select></div>
  );
}
