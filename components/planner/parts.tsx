"use client";
// Éléments du planificateur : pastille (calendrier), ligne de poste (liste et jour), montant modifiable sur place,
// saisie rapide d'un jour, choix « ce mois / les suivants ».
import { memo, useEffect, useRef, useState } from "react";
import { RevenueName, useRevenueOwners } from "@/components/couple/revenue";
import Amount from "@/components/ui/Amount";
import { buttonClass } from "@/components/ui/Button";
import { fieldBase } from "@/components/ui/Field";
import { parseAmountExpr } from "@/lib/calendar/month";
import type { Item } from "@/lib/planner/model";

const STATUS_LABEL = { planned: "Prévu", paid: "Payé", unscheduled: "À planifier" } as const;
/** Décimales seulement si le montant en a (12,50 € reste 12,50 €, 900 € reste 900 €). */
export const dg = (v: number) => (Math.abs(Math.round(v * 100) % 100) === 0 ? 0 : 2);
export const dayNum = (iso: string) => Number(iso.slice(8));
export const dayLabel = (iso: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric" }) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("fr-BE", opts); };

/** Pastille d'un poste dans une case du calendrier : 26 px, rayon 6 px, barre de couleur de 3 px, montant aligné. */
export const Chip = memo(function Chip({ it, color, selected, dim, onSelect, onDragStart }: {
  it: Item; color: string; selected: boolean; dim?: boolean; onSelect: (it: Item, e: React.MouseEvent) => void; onDragStart?: (e: React.PointerEvent, it: Item) => void;
}) {
  const out = it.group !== "revenus";
  return (
    <button type="button" data-chip={it.key} onClick={(e) => { e.stopPropagation(); onSelect(it, e); }} onPointerDown={it.draggable && onDragStart ? (e) => onDragStart(e, it) : undefined}
      aria-pressed={selected} aria-label={`${it.name}, ${Math.round(it.amount)} euros, ${STATUS_LABEL[it.status]}${it.overdue ? ", en retard" : ""}`}
      className={`planner-chip is-${it.status} ${it.overdue ? "is-overdue" : ""} ${selected ? "is-selected" : ""} ${dim ? "is-dim" : ""} ${it.draggable ? "cursor-grab" : ""}`} style={{ "--chip-c": color } as React.CSSProperties}>
      <span className="truncate"><RevenueName name={it.name} group={it.group} category={it.category} mark={false} /></span>
      <span className="tabular-nums shrink-0">{it.status === "paid" && <span className="planner-chip-check" aria-hidden="true">✓</span>}{out ? "" : "+"}<Amount value={it.amount} digits={dg(it.amount)} subtle /></span>
    </button>
  );
});

/** Statut en un signe (titre + texte pour les lecteurs d'écran) : ○ prévu, ✓ payé, ◌ à planifier. */
export function StatusMark({ status, overdue }: { status: Item["status"]; overdue?: boolean }) {
  const label = overdue ? "En retard" : STATUS_LABEL[status];
  return <span className={`planner-mark is-${status} ${overdue ? "is-overdue" : ""}`} title={label}><span className="sr-only">{label}</span></span>;
}

/** Montant modifiable sur place : clic → champ ; Entrée enregistre, Échap annule. */
export function InlineAmount({ value, onSave, disabled, label }: { value: number; onSave: (v: number) => Promise<string | null> | void; disabled?: boolean; label: string }) {
  const [edit, setEdit] = useState(false); const [v, setV] = useState(""); const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (edit) { setV(String(value).replace(".", ",")); setTimeout(() => ref.current?.select(), 0); } }, [edit, value]);
  if (disabled) return <span className="tabular-nums"><Amount value={value} /></span>;
  if (!edit) return <button type="button" className="tabular-nums rounded px-1 -mx-1 hover:bg-gray-100 focus-visible:bg-gray-100" aria-label={`Modifier le montant de ${label}`} onClick={(e) => { e.stopPropagation(); setEdit(true); }}><Amount value={value} digits={dg(value)} subtle /></button>;
  const save = () => { const n = parseAmountExpr(v); setEdit(false); if (n != null && n > 0 && Math.abs(n - value) > 0.004) onSave(n); };
  return <input ref={ref} inputMode="decimal" aria-label={`Montant de ${label}`} value={v} onChange={(e) => setV(e.target.value)} onClick={(e) => e.stopPropagation()}
    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } if (e.key === "Escape") { e.preventDefault(); setEdit(false); } }} onBlur={save}
    className={`${fieldBase} w-24 px-2 py-0.5 text-right tabular-nums`} />;
}

/** Ligne d'un poste (colonne « Postes » et détail d'un jour). */
export const ItemRow = memo(function ItemRow({ it, color, selected, onSelect, onPay, onAmount, onDragStart, showDate, trailing }: {
  it: Item; color: string; selected: boolean; onSelect: (it: Item, e: React.MouseEvent) => void; onPay?: (it: Item, paid: boolean) => void; onAmount?: (it: Item, v: number) => void;
  onDragStart?: (e: React.PointerEvent, it: Item) => void; showDate?: boolean; trailing?: React.ReactNode;
}) {
  const isCat = it.kind === "category", usual = isCat && it.usual != null;
  const payable = it.kind === "fixed" || it.kind === "planned" || (usual && !!onPay);
  if (it.kind === "info") return (
    <li className="planner-row is-info" data-row={it.key}><span className="w-3 shrink-0" aria-hidden="true" /><span className="w-4 shrink-0" aria-hidden="true" /><span className="w-[3px] shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate text-muted">{it.name}</span><span className="text-small tabular-nums text-muted"><Amount value={it.amount} digits={dg(it.amount)} /></span><StatusMark status={it.status} /></li>
  );
  return (
    <li className={`planner-row group ${selected ? "is-selected" : ""} ${it.status === "paid" && !isCat ? "is-paid" : ""}`} onClick={(e) => onSelect(it, e)} data-row={it.key}>
      {it.draggable && onDragStart ? (
        <span data-edit className="planner-handle" onPointerDown={(e) => onDragStart(e, it)} aria-hidden="true" title="Glisser vers un jour">⋮⋮</span>
      ) : <span className="w-3 shrink-0" aria-hidden="true" />}
      {payable ? (
        <input type="checkbox" data-edit className="planner-check" checked={it.status === "paid"} aria-label={`${it.name} ${it.group === "revenus" ? "reçu" : "payé"}`} onClick={(e) => e.stopPropagation()} onChange={(e) => onPay?.(it, e.target.checked)} />
      ) : <span className="w-4 shrink-0" aria-hidden="true" />}
      <span className="h-4 w-[3px] rounded-full shrink-0" style={{ background: color }} aria-hidden="true" />
      <button type="button" className="min-w-0 flex-1 text-left truncate focus-visible:underline" aria-pressed={selected} onClick={(e) => { e.stopPropagation(); onSelect(it, e); }}>
        {isCat ? it.name : <RevenueName name={it.name} group={it.group} category={it.category} />}
        {showDate && it.date && <span className="text-caption text-muted"> · {dayLabel(it.date)}</span>}
      </button>
      <span className={`text-small ${isCat && (it.amount === 0 || usual) ? "text-muted" : ""}`}>
        {usual ? <span className="planner-usual" title="Estimé d'après vos derniers mois">{it.amount > 0 && <><Amount value={it.amount} digits={dg(it.amount)} /> + </>}<span aria-label="environ">≈ </span>{onAmount ? <InlineAmount value={it.usual!} label={it.name} onSave={(v) => onAmount(it, v)} /> : <span className="tabular-nums"><Amount value={it.usual!} digits={dg(it.usual!)} /></span>}</span>
          : onAmount && it.editableAmount && it.kind !== "category" ? <InlineAmount value={it.paidAmount ?? it.amount} label={it.name} onSave={(v) => onAmount(it, v)} /> : <span className="tabular-nums"><Amount value={isCat ? it.amount : it.paidAmount ?? it.amount} digits={dg(isCat ? it.amount : it.paidAmount ?? it.amount)} subtle /></span>}
      </span>
      {(!isCat || usual) && <StatusMark status={it.status} overdue={it.overdue} />}
      {trailing && <span data-edit className="flex shrink-0" onClick={(e) => e.stopPropagation()}>{trailing}</span>}
    </li>
  );
});

/** Saisie rapide dans un jour : montant + catégorie. Entrée enregistre, Tab passe au champ suivant, Échap ferme. */
export function QuickEntry({ date, future, cats, initialCategory, initialGroup, initialAmount, onSave, onClose, onNew }: {
  date: string; future: boolean; cats: { name: string; group: string; archived?: boolean }[]; initialCategory?: string; initialGroup?: "revenus" | "fixes" | "variables";
  /** Dernier montant connu de la catégorie glissée : pré-rempli et sélectionné (taper le remplace, Entrée le valide). */
  initialAmount?: number | null;
  onSave: (q: { amount: number; category: string; group: "revenus" | "fixes" | "variables" }) => void; onClose: () => void;
  /** « Nouvelle catégorie… » : la saisie complète, où l'on peut la créer */ onNew?: () => void;
}) {
  const [expr, setExpr] = useState(initialAmount != null ? String(initialAmount).replace(".", ",") : ""); const [cat, setCat] = useState(initialCategory ? `${initialGroup ?? "variables"}|${initialCategory}` : ""); const [err, setErr] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { setTimeout(() => { ref.current?.focus(); ref.current?.select(); }, 0); }, []);
  const revenue = useRevenueOwners(cats);
  const opts = cats.filter((c) => !c.archived && (c.group === "variables" || c.group === "fixes" || c.group === "revenus"));
  const submit = () => {
    const a = parseAmountExpr(expr); if (a == null || a <= 0) { setErr("Montant"); ref.current?.focus(); return; }
    const [g, ...rest] = cat.split("|"); const c = rest.join("|"); if (!c) { setErr("Catégorie"); return; }
    onSave({ amount: a, category: c, group: g as any });
  };
  return (
    <div role="dialog" aria-label={`Ajouter le ${dayLabel(date, { day: "numeric", month: "long" })}`} className="planner-quick" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); onClose(); } if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); submit(); } }}>
      <p className="text-caption text-muted mb-1.5">{future ? "Prévoir" : "Dépense"} · {dayLabel(date, { day: "numeric", month: "long" })}</p>
      <div className="flex gap-1.5">
        <input ref={ref} inputMode="decimal" placeholder="0,00" aria-label="Montant" aria-invalid={err === "Montant"} value={expr} onChange={(e) => { setExpr(e.target.value); setErr(null); }}
          className={`${fieldBase} w-20 px-2 py-1 text-right tabular-nums`} />
        <select aria-label="Catégorie" aria-invalid={err === "Catégorie"} value={cat} onChange={(e) => { if (e.target.value === "+" && onNew) { onNew(); return; } setCat(e.target.value); setErr(null); }} className={`${fieldBase} min-w-0 flex-1 px-2 py-1 text-small`}>
          <option value="">Catégorie…</option>
          {(["variables", "fixes", ...(revenue ? [] : ["revenus" as const])] as const).map((g) => (
            <optgroup key={g} label={g === "variables" ? "Variables" : g === "fixes" ? "Charges fixes" : "Revenus"}>
              {opts.filter((c) => c.group === g).map((c) => <option key={g + c.name} value={`${g}|${c.name}`}>{c.name}</option>)}
            </optgroup>
          ))}
          {revenue?.group(opts.filter((c) => c.group === "revenus"), (c) => c.name).map((x) => (
            <optgroup key={x.owner ?? "both"} label={`Revenus, ${x.name}`}>{x.items.map((c) => <option key={c.name} value={`revenus|${c.name}`}>{revenue.short(c.name)}</option>)}</optgroup>
          ))}
          {onNew && <option value="+">Nouvelle catégorie…</option>}
        </select>
      </div>
      {err && <p role="alert" className="text-caption text-negative mt-1">{err === "Montant" ? "Indiquez un montant" : "Choisissez une catégorie"}</p>}
      <div className="flex justify-between items-center mt-2">
        <span className="text-caption text-muted">{initialAmount != null ? "Dernier montant repris · Entrée pour enregistrer" : "Entrée pour enregistrer"}</span>
        <span className="flex gap-1"><button type="button" className={buttonClass("ghost")} onClick={onClose}>Annuler</button><button type="button" className={buttonClass("primary")} onClick={submit}>{future ? "Prévoir" : "Ajouter"}</button></span>
      </div>
    </div>
  );
}

/** « Ce mois-ci » ou « Tous les mois suivants » (charges fixes et versements d'objectifs). */
export function ScopeChoice({ name, date, at, onPick, onCancel }: { name: string; date: string; at: { x: number; y: number }; onPick: (s: "month" | "future") => void; onCancel: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.querySelector("button")?.focus(); const k = (e: KeyboardEvent) => { if (e.key === "Escape") onCancel(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onCancel]);
  const left = Math.max(8, Math.min(at.x - 140, (typeof window !== "undefined" ? window.innerWidth : 1000) - 296));
  const top = Math.max(8, Math.min(at.y + 12, (typeof window !== "undefined" ? window.innerHeight : 800) - 150));
  return (
    <div ref={ref} role="dialog" aria-label="Portée du déplacement" className="planner-pop fixed z-50 w-72" style={{ left, top }}>
      <p className="text-small">Déplacer <strong className="font-medium">{name}</strong> au {dayLabel(date, { day: "numeric", month: "long" })}</p>
      <div className="mt-2 flex flex-col gap-1">
        <button type="button" className="planner-pop-btn" onClick={() => onPick("month")}>Ce mois-ci seulement</button>
        <button type="button" className="planner-pop-btn" onClick={() => onPick("future")}>Ce mois et tous les suivants</button>
        <button type="button" className="text-caption text-muted mt-1 self-start underline" onClick={onCancel}>Annuler</button>
      </div>
    </div>
  );
}
