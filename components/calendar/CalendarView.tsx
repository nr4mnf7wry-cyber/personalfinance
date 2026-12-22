"use client";
// Calendrier partagé par Saisie (mode « saisie ») et Flux (mode « aperçu ») : même composant, mêmes interactions, mêmes chiffres.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import EntrySheet, { type Cat, type SheetGoal } from "@/components/calendar/EntrySheet";
import TotalsBar from "@/components/calendar/TotalsBar";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import { ErrorState, PageSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { MONTH_LABELS } from "@/lib/budget/categories";
import type { CalendarMonth, DayEntry, Pillar } from "@/lib/calendar/month";
import type { useCalendarMonth } from "@/lib/hooks/useCalendarMonth";
import { VIZ } from "@/lib/theme";

export const PILLAR_COLOR: Record<Pillar | "fixes" | "none", string> = { essentiel: VIZ[0], plaisir: VIZ[1], culture: VIZ[2], imprevu: VIZ[3], fixes: "rgb(var(--c-gray-300))", none: "rgb(var(--c-gray-400))" };
const WD = ["L", "M", "M", "J", "V", "S", "D"];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parse = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const todayIso = () => iso(new Date());

type Cal = ReturnType<typeof useCalendarMonth>;

export default function CalendarView({ mode, year, month, onMonth, c, cats, projects, accounts, renderExtra }: {
  mode: "entry" | "overview"; year: number; month: number; onMonth: (y: number, m: number) => void; c: Cal; cats: Cat[]; projects: SheetGoal[]; accounts: { id: string; name: string }[];
  renderExtra?: (category: Cat | null, amount: number | null, date: string) => React.ReactNode;
}) {
  const toast = useToast();
  const [view, setView] = useState<"month" | "week">("month");
  const [sel, setSel] = useState<string>(() => { const t = todayIso(); return t.startsWith(`${year}-${String(month).padStart(2, "0")}`) ? t : `${year}-${String(month).padStart(2, "0")}-01`; });
  const [sheet, setSheet] = useState<{ open: boolean; initial: DayEntry | null }>({ open: false, initial: null });
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => { if (window.matchMedia("(max-width: 767px)").matches) setView("week"); }, []);
  useEffect(() => { if (!sel.startsWith(`${year}-${String(month).padStart(2, "0")}`)) { const t = todayIso(); setSel(t.startsWith(`${year}-${String(month).padStart(2, "0")}`) ? t : `${year}-${String(month).padStart(2, "0")}-01`); } }, [year, month]); // eslint-disable-line react-hooks/exhaustive-deps
  // Saisie : la feuille s'ouvre sur aujourd'hui
  const opened = useRef(false);
  useEffect(() => { if (mode === "entry" && !opened.current && c.data && new URLSearchParams(window.location.search).get("ajouter") === "1") { opened.current = true; setSheet({ open: true, initial: null }); const u = new URL(window.location.href); u.searchParams.delete("ajouter"); window.history.replaceState(window.history.state, "", u.toString()); } }, [mode, c.data]);

  const pillarOf = useCallback((name: string, group: string): Pillar | "fixes" | "none" => (group === "fixes" ? "fixes" : ((cats.find((x) => x.name === name && x.group === group)?.pillar as Pillar) ?? "none")), [cats]);
  const usage = useMemo(() => { const u: Record<string, number> = {}; for (const d of c.data?.days ?? []) u[d.category] = (u[d.category] ?? 0) + 1; return u; }, [c.data]);

  const move = useCallback((days: number) => {
    const d = parse(sel); d.setDate(d.getDate() + days); const s = iso(d);
    if (d.getFullYear() !== year || d.getMonth() + 1 !== month) onMonth(d.getFullYear(), d.getMonth() + 1);
    setSel(s);
  }, [sel, year, month, onMonth]);
  const openSheet = useCallback(() => setSheet({ open: true, initial: null }), []);
  const onKey = useCallback((e: React.KeyboardEvent) => {
    const k = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key as string];
    if (k) { e.preventDefault(); move(k); return; }
    if (e.key === "Enter") { e.preventDefault(); openSheet(); }
  }, [move, openSheet]);
  const week = useMemo(() => { const d0 = parse(sel); d0.setDate(d0.getDate() - ((d0.getDay() + 6) % 7)); return Array.from({ length: 7 }, (_, i) => { const d = new Date(d0); d.setDate(d.getDate() + i); return iso(d); }); }, [sel]);

  async function submit(e: Omit<DayEntry, "id"> & { projectLineId?: string | null }, next: boolean) {
    if (sheet.initial) { const err = await c.update(sheet.initial, e); if (err) return err; setSheet({ open: false, initial: null }); return null; }
    // Ajout optimiste : la journée et le reste à dépenser changent tout de suite ; l'enregistrement continue en arrière-plan
    c.add(e).then((err) => { if (err) toast(err, "error"); });
    setFlash(e.date); setTimeout(() => setFlash(null), 400);
    if (!next) setSheet({ open: false, initial: null });
    return null;
  }
  async function del(e: DayEntry) {
    const err = await c.remove(e);
    if (err) { toast(err, "error"); return; }
    toast(`${e.category} supprimé`, "success", { label: "Annuler", onClick: () => { c.add({ date: e.date, group: e.group, category: e.category, amount: e.amount, note: e.note ?? null, projectId: e.projectId ?? null, accountId: e.accountId ?? null, fixedCostId: e.fixedCostId ?? null }); } });
  }
  async function pay(o: { date: string; category: string; amount: number; fixedCostId: string }) {
    const err = await c.add({ date: o.date, group: "fixes", category: o.category, amount: o.amount, fixedCostId: o.fixedCostId, note: null });
    if (err) toast(err, "error");
  }

  if (c.error && !c.cal) return <ErrorState message={c.error} onRetry={() => c.reload()} />;
  if (!c.cal) return <PageSkeleton rows={5} />;
  const cal = c.cal;
  const selCell = cal.days.find((d) => d.date === sel);
  const first = parse(cal.days[0].date); const lead = (first.getDay() + 6) % 7;
  const today = todayIso();

  return (
    <div className="space-y-5 cal-root">
      <TotalsBar t={cal.totals} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Button variant="ghost" aria-label="Mois précédent" onClick={() => { const i = year * 12 + month - 2; onMonth(Math.floor(i / 12), (i % 12) + 1); }}>‹</Button>
          <h2 className="text-h3 min-w-[9rem] text-center">{MONTH_LABELS[month - 1]} {year}</h2>
          <Button variant="ghost" aria-label="Mois suivant" onClick={() => { const i = year * 12 + month; onMonth(Math.floor(i / 12), (i % 12) + 1); }}>›</Button>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-line p-0.5 text-small" role="radiogroup" aria-label="Affichage">
            {(["month", "week"] as const).map((v) => <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)} className={`px-3 py-1 rounded-md ${view === v ? "bg-ink text-surface" : "text-muted"}`}>{v === "month" ? "Mois" : "Semaine"}</button>)}
          </div>
          <Button variant="primary" onClick={() => setSheet({ open: true, initial: null })} aria-keyshortcuts="Enter">+ Ajouter</Button>
        </div>
      </div>

      {cal.undated.length > 0 && (
        <details className="card px-4 py-2 text-small">
          <summary className="cursor-pointer flex justify-between gap-3"><span>Mois (sans date)</span><span className="tabular-nums"><Amount value={cal.undated.filter((u) => u.group !== "revenus").reduce((a, u) => a + u.amount, 0)} digits={0} /></span></summary>
          <ul className="mt-2 divide-y divide-line">{cal.undated.map((u) => <li key={u.group + u.category} className="py-1.5 flex justify-between"><span>{u.category}{u.group === "revenus" && <span className="text-muted"> · revenu</span>}</span><Amount value={u.amount} /></li>)}</ul>
        </details>
      )}

      <Grid view={view} cal={cal} sel={sel} flash={flash} today={today} lead={lead} week={week} year={year} month={month} pillarOf={pillarOf} setSel={setSel} move={move} onKey={onKey} onMonth={onMonth} openSheet={openSheet} />
      {selCell && (
        <section aria-label="Jour sélectionné" className="card divide-y divide-line">
          <div className="px-4 py-2.5 flex items-center justify-between">
            <h3 className="text-sm font-medium first-letter:uppercase">{parse(sel).toLocaleDateString("fr-BE", { weekday: "long", day: "numeric", month: "long" })}</h3>
            <span className="text-small tabular-nums text-muted">{selCell.spent > 0 && <Amount value={selCell.spent} />}</span>
          </div>
          {selCell.planned.map((o) => (
            <div key={o.fixedCostId} className="px-4 py-2.5 flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0"><span className="truncate">{o.name}</span> <span className={`ml-1 rounded px-1.5 py-0.5 text-caption ${o.paid ? "bg-positive-soft text-positive" : "bg-gray-100 text-gray-600"}`}>{o.paid ? "Payé" : "Prévu"}</span></span>
              <span className="flex items-center gap-2"><Amount value={o.amount} />{!o.paid && sel <= today && <Button size="sm" onClick={() => pay(o)}>Payé</Button>}</span>
            </div>
          ))}
          {selCell.entries.filter((e) => !e.fixedCostId).map((e) => (
            <SwipeRow key={e.id} onDelete={() => del(e)}>
              <button type="button" onClick={() => setSheet({ open: true, initial: e })} className="flex-1 min-w-0 text-left flex items-center gap-2">
                <span className="h-2 w-2 rounded-full shrink-0" style={{ background: e.group === "revenus" ? "rgb(var(--c-positive))" : PILLAR_COLOR[pillarOf(e.category, e.group)] }} aria-hidden="true" />
                <span className="truncate">{e.category}{e.note ? <span className="text-muted"> · {e.note}</span> : null}{e.pending ? <span className="text-caption text-muted"> · enregistrement…</span> : null}</span>
              </button>
              <span className={`tabular-nums ${e.group === "revenus" ? "text-positive" : ""}`}>{e.group === "revenus" ? "+" : ""}<Amount value={e.amount} /></span>
              <Button variant="ghost" size="sm" aria-label={`Supprimer ${e.category}`} onClick={() => del(e)}>×</Button>
            </SwipeRow>
          ))}
          {selCell.entries.filter((e) => e.fixedCostId).map((e) => (
            <div key={e.id} className="px-4 py-2 flex items-center justify-between gap-3 text-small text-muted"><span>{e.category} · {e.note ?? "payée"}</span>
              <span className="flex items-center gap-2"><Amount value={e.amount} /><Button variant="ghost" size="sm" aria-label={`Annuler le paiement ${e.category}`} onClick={() => del(e)}>×</Button></span></div>
          ))}
          {selCell.entries.length === 0 && selCell.planned.length === 0 && (
            <button type="button" onClick={() => setSheet({ open: true, initial: null })} className="w-full px-4 py-4 text-small text-muted hover:text-ink text-left">+ Ajouter une dépense ou un revenu</button>
          )}
        </section>
      )}

      <EntrySheet open={sheet.open} date={sel} initial={sheet.initial} cats={cats} usage={usage} projects={projects} accounts={accounts}
        onClose={() => setSheet({ open: false, initial: null })} onSubmit={submit}>
        {renderExtra ? (cat, amount) => renderExtra(cat, amount, sel) : undefined}
      </EntrySheet>
    </div>
  );
}

// Ligne glissable : glisser vers la gauche pour supprimer (tactile) ; le bouton × reste pour la souris et le clavier
function SwipeRow({ children, onDelete }: { children: React.ReactNode; onDelete: () => void }) {
  const [dx, setDx] = useState(0); const x0 = useRef<number | null>(null);
  return (
    <div className="relative overflow-hidden">
      <div aria-hidden="true" className="absolute inset-y-0 right-0 flex items-center pr-4 text-caption text-negative">Supprimer</div>
      <div className="relative bg-surface px-4 py-2.5 flex items-center gap-3 text-sm" style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: x0.current == null ? "transform var(--motion-base) var(--ease-standard)" : "none" }}
        onTouchStart={(e) => { x0.current = e.touches[0].clientX; }}
        onTouchMove={(e) => { if (x0.current != null) setDx(Math.min(0, e.touches[0].clientX - x0.current)); }}
        onTouchEnd={() => { const d = dx; x0.current = null; setDx(0); if (d < -90) onDelete(); }}>
        {children}
      </div>
    </div>
  );
}

// Grille du mois / bande de la semaine : mémorisée, pour qu'ouvrir la feuille de saisie ne redessine pas les 31 jours
const Grid = memo(function Grid({ view, cal, sel, flash, today, lead, week, year, month, pillarOf, setSel, move, onKey, onMonth, openSheet }: {
  view: "month" | "week"; cal: CalendarMonth; sel: string; flash: string | null; today: string; lead: number; week: string[]; year: number; month: number;
  pillarOf: (name: string, group: string) => Pillar | "fixes" | "none"; setSel: (s: string) => void; move: (d: number) => void; onKey: (e: React.KeyboardEvent) => void; onMonth: (y: number, m: number) => void; openSheet: () => void;
}) {
  const cellOf = (s: string) => cal.days.find((d) => d.date === s);
  const setSheet = (_: unknown) => openSheet();
  const Dots = ({ cell }: { cell: CalendarMonth["days"][number] }) => (
    <span className="flex gap-0.5 justify-center min-h-[6px]" aria-hidden="true">
      {Array.from(new Set(cell.entries.filter((e) => e.group !== "revenus").map((e) => pillarOf(e.category, e.group)))).slice(0, 4).map((p) => <span key={p} className="h-1.5 w-1.5 rounded-full" style={{ background: PILLAR_COLOR[p] }} />)}
    </span>
  );
  const dayLabel = (cell: CalendarMonth["days"][number]) => `${parse(cell.date).toLocaleDateString("fr-BE", { weekday: "long", day: "numeric", month: "long" })}${cell.spent ? `, dépensé ${Math.round(cell.spent)} €` : ""}${cell.planned.some((p) => !p.paid) ? ", charge fixe prévue" : ""}`;
  return (
    <>
      {view === "month" ? (
        <div role="grid" aria-label={`Calendrier de ${MONTH_LABELS[month - 1]} ${year}`} onKeyDown={onKey} className="grid grid-cols-7 gap-px rounded-xl overflow-hidden border border-line bg-line">
          {WD.map((d, i) => <div key={i} role="columnheader" className="bg-surface text-center text-caption text-muted py-1">{d}</div>)}
          {Array.from({ length: lead }, (_, i) => <div key={`l${i}`} className="bg-gray-50/60" aria-hidden="true" />)}
          {cal.days.map((cell) => {
            const d = Number(cell.date.slice(8)); const isSel = cell.date === sel; const future = cell.date > today;
            return (
              <button key={cell.date} type="button" role="gridcell" aria-selected={isSel} aria-label={dayLabel(cell)} tabIndex={isSel ? 0 : -1}
                onClick={() => setSel(cell.date)} onDoubleClick={() => { setSel(cell.date); setSheet({ open: true, initial: null }); }}
                className={`bg-surface min-h-[72px] sm:min-h-[84px] p-1.5 text-left flex flex-col gap-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${isSel ? "ring-2 ring-inset ring-accent" : ""} ${flash === cell.date ? "day-pop" : ""}`}>
                <span className={`text-caption ${cell.date === today ? "inline-flex h-5 w-5 items-center justify-center rounded-full bg-ink text-surface" : "text-muted"}`}>{d}</span>
                {cell.spent > 0 && <span className="text-small font-medium tabular-nums truncate"><Amount value={cell.spent} digits={0} /></span>}
                {cell.income > 0 && <span className="text-caption text-positive tabular-nums truncate">+<Amount value={cell.income} digits={0} /></span>}
                {cell.planned.filter((p) => !p.paid).slice(0, 1).map((p) => <span key={p.fixedCostId} className={`text-[10px] leading-tight truncate rounded px-1 border border-dashed border-line ${future ? "text-muted" : "text-warning"}`}>{p.name}</span>)}
                <Dots cell={cell} />
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-1">
            <Button variant="ghost" aria-label="Semaine précédente" onClick={() => move(-7)}>‹</Button>
            <div className="grid grid-cols-7 gap-1 flex-1" role="listbox" aria-label="Semaine"
              onTouchStart={(e) => ((e.currentTarget as any)._x = e.touches[0].clientX)}
              onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - ((e.currentTarget as any)._x ?? 0); if (Math.abs(dx) > 50) move(dx < 0 ? 7 : -7); }}>
              {week.map((s, i) => { const cell = cellOf(s); const isSel = s === sel; return (
                <button key={s} type="button" role="option" aria-selected={isSel} onClick={() => { if (!cell) { const d = parse(s); onMonth(d.getFullYear(), d.getMonth() + 1); } setSel(s); }}
                  className={`rounded-xl py-2 flex flex-col items-center gap-0.5 border ${isSel ? "border-accent bg-cream/60" : "border-line"} ${flash === s ? "day-pop" : ""}`}>
                  <span className="text-caption text-muted">{WD[i]}</span>
                  <span className={`text-small font-medium ${s === today ? "underline decoration-accent decoration-2 underline-offset-4" : ""}`}>{Number(s.slice(8))}</span>
                  <span className="text-[10px] tabular-nums text-muted min-h-[14px]">{cell && cell.spent > 0 ? <Amount value={cell.spent} digits={0} /> : ""}</span>
                  {cell && <Dots cell={cell} />}
                </button>); })}
            </div>
            <Button variant="ghost" aria-label="Semaine suivante" onClick={() => move(7)}>›</Button>
          </div>
        </div>
      )}

    </>
  );
});
