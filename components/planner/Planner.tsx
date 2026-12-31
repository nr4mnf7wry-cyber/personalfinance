"use client";
// Planificateur du mois — UN composant pour Saisie (ouvert sur la saisie) et Plan > Ce mois (ouvert sur l'aperçu).
// Ordinateur (≥ 1024 px) : colonne « Postes » (320 px) + calendrier du mois ; tablette : postes dans un tiroir ;
// mobile : bande de la semaine + liste du jour, postes dans une feuille du bas.
// Glisser un poste sur un jour le planifie ; le ramener dans la liste le remet « à planifier ».
// Sans souris : sélectionner un poste → « Planifier » → choisir un jour ; ou sélectionner un jour → « Ajouter ».
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import EntrySheet, { type EntryGroup } from "@/components/calendar/EntrySheet";
import { RevenueContext, RevenueHead, useRevenueOwners, type RevenueOwners } from "@/components/couple/revenue";
import { useDragDrop, type DropTarget } from "@/components/planner/dnd";
import { Chip, ItemRow, QuickEntry, ScopeChoice, StatusMark, dayLabel, dayNum, dg } from "@/components/planner/parts";
import StatementHeader, { type Focus, type Intro } from "@/components/planner/StatementHeader";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { MONTH_LABELS } from "@/lib/budget/categories";
import type { DayEntry, Pillar } from "@/lib/calendar/month";
import { activeView, previewOn } from "@/lib/couple/client";
import type { Owner } from "@/lib/couple/names";
import { fetchMonth } from "@/lib/hooks/useCalendarMonth";
import type { Planner as P, Scope } from "@/lib/hooks/usePlanner";
import { reducedMotion } from "@/lib/hooks/useReveal";
import { colorOf } from "@/lib/planner/colors";
import { FILTERS, SECTIONS, SECTION_LABEL, addDays, byName, lastAmountFor, type Filter, shownAmount, type Item, type ListRow, type NameGroup, type Section } from "@/lib/planner/model";

const WD = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const MAX_CHIPS = 2;
// Terme de l'équation → postes mis en évidence
const inFocus = (it: Item, f: Focus) => !f || (f === "planifiees" ? it.kind === "planned" && it.group !== "revenus" : f === "epargne" ? false : it.group === f && !(it.kind === "planned" && f !== "revenus"));

export default function Planner({ p, focus, year, month, onMonth, header, intro, renderExtra }: {
  p: P; focus: "entry" | "overview"; year: number; month: number; onMonth: (y: number, m: number) => void;
  header?: React.ReactNode; intro?: Intro; renderExtra?: (category: any, amount: number | null, date: string) => React.ReactNode;
}) {
  const [highlight, setHighlight] = useState<Focus>(null);
  const toast = useToast();
  const prefix = `${year}-${String(month).padStart(2, "0")}`;
  const initialDay = () => (p.today.startsWith(prefix) ? p.today : `${prefix}-01`);
  const [view, setView] = useState<"calendrier" | "liste">("calendrier");
  const [selDay, setSelDay] = useState<string>(initialDay);
  const [sel, setSel] = useState<string[]>([]);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [quick, setQuick] = useState<{ date: string; category?: string; group?: "revenus" | "fixes" | "variables"; amount?: number | null } | null>(null);
  const [picking, setPicking] = useState<string[] | null>(null);
  const [scope, setScope] = useState<{ keys: string[]; date: string; at: { x: number; y: number } } | null>(null);
  const [sheet, setSheet] = useState<{ open: boolean; initial: DayEntry | null; start?: EntryGroup; owner?: Owner }>({ open: false, initial: null });
  const [postes, setPostes] = useState(false); // tiroir (tablette) / feuille du bas (mobile)
  const [filter, setFilter] = useState<Filter>("tout");

  useEffect(() => { if (!selDay.startsWith(prefix)) setSelDay(initialDay()); setSel([]); setPicking(null); setQuick(null); }, [prefix]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const v = new URLSearchParams(window.location.search).get("vue"); if (v === "liste") setView("liste"); }, []);
  const chooseView = (v: "calendrier" | "liste") => { setView(v); const u = new URL(window.location.href); if (v === "liste") u.searchParams.set("vue", v); else u.searchParams.delete("vue"); window.history.replaceState(window.history.state, "", u.toString()); };

  // Saisie (« + Saisie ») : saisie rapide ouverte sur aujourd'hui
  const opened = useRef(false);
  useEffect(() => {
    if (focus !== "entry" || opened.current || !p.model) return;
    if (new URLSearchParams(window.location.search).get("ajouter") !== "1") return;
    if (!p.today.startsWith(prefix)) return; // un autre mois était ouvert : la page passe d'abord sur aujourd'hui
    opened.current = true; const u = new URL(window.location.href); u.searchParams.delete("ajouter"); window.history.replaceState(window.history.state, "", u.toString());
    if (!empty && window.matchMedia("(min-width: 768px)").matches) setQuick({ date: p.today }); else setSheet({ open: true, initial: null });
  }, [focus, p.model, p.today, prefix]); // eslint-disable-line react-hooks/exhaustive-deps

  const revenue = useRevenueOwners(p.ctx.cats); const locked = !!activeView() || previewOn(); // vue d'un prénom, aperçu : consultation
  const pillarOf = useCallback((c: string) => ((p.ctx.cats.find((x) => x.name === c && x.group === "variables")?.pillar as Pillar) ?? null), [p.ctx.cats]);
  // Compte à deux : un revenu porte la couleur de la personne
  const people = useMemo(() => (revenue && p.model ? revenue.group(p.model.panel.revenus.filter((i) => i.kind !== "info"), (i) => i.category).map((g) => {
    const known = g.items.filter((i) => i.kind !== "category" || i.amount > 0 || i.usual != null || p.data?.lines.some((l) => l.group === "revenus" && l.category === i.category)); const open = known.some((i) => i.usual != null || (i.kind === "planned" && i.status !== "paid"));
    return { owner: g.owner, name: g.name, estimated: open, value: known.length ? known.reduce((a, i) => a + (i.kind === "category" ? i.amount + (i.usual ?? 0) : i.status === "paid" ? 0 : i.amount), 0) : null };
  }) : undefined), [revenue, p.model, p.data]);
  const color = useCallback((it: Item) => (it.group === "revenus" && revenue?.colorOf(it.category)) || colorOf(it, pillarOf), [pillarOf, revenue]);
  const byKey = useMemo(() => { const m = new Map<string, Item>(); if (p.model) { for (const it of p.model.items) m.set(it.key, it); for (const s of SECTIONS) for (const it of p.model.panel[s]) m.set(it.key, it); } return m; }, [p.model]);
  const selected = useMemo(() => sel.map((k) => byKey.get(k)).filter(Boolean) as Item[], [sel, byKey]);

  const report = useCallback((err: string | null | undefined) => { if (err) toast(err, "error"); }, [toast]);
  const addTo = useCallback((start?: EntryGroup, owner?: Owner) => { setQuick(null); setPostes(false); setSheet({ open: true, initial: null, start, owner }); }, []);
  // Aucune catégorie : la saisie complète s'ouvre (la saisie rapide n'aurait rien à proposer)
  const empty = p.ctx.ready && !p.ctx.cats.some((c) => !c.archived && c.group !== "epargne");
  const openDay = useCallback((q: NonNullable<typeof quick>) => { if (empty) addTo(); else setQuick(q); }, [empty, addTo]);

  // ---- Sélection : clic = un poste ; Maj + clic = plusieurs ----
  const order = useMemo(() => (p.model ? SECTIONS.flatMap((s) => p.model!.panel[s].map((i) => i.key)) : []), [p.model]);
  const onSelect = useCallback((it: Item, e: React.MouseEvent) => {
    if (picking) return;
    if (e.shiftKey && anchor) {
      const a = order.indexOf(anchor), b = order.indexOf(it.key);
      if (a >= 0 && b >= 0) { const [i, j] = a < b ? [a, b] : [b, a]; setSel((s) => Array.from(new Set([...s, ...order.slice(i, j + 1)]))); return; }
      setSel((s) => (s.includes(it.key) ? s.filter((k) => k !== it.key) : [...s, it.key])); return;
    }
    if (e.metaKey || e.ctrlKey) { setSel((s) => (s.includes(it.key) ? s.filter((k) => k !== it.key) : [...s, it.key])); setAnchor(it.key); return; }
    setSel((s) => (s.length === 1 && s[0] === it.key ? [] : [it.key])); setAnchor(it.key);
    if (it.date) setSelDay(it.date);
  }, [picking, anchor, order]);

  // ---- Planifier (glisser-déposer ou clavier) ----
  const scheduleKeys = useCallback(async (keys: string[], date: string, sc: Scope) => {
    for (const k of keys) { const it = byKey.get(k); if (!it) continue;
      if (it.kind === "category") {
        const group = it.group === "revenus" || it.group === "fixes" ? it.group : "variables";
        // Montant repris : dernière dépense de la catégorie ce mois-ci, sinon le mois précédent (déjà en cache)
        let amount = it.usual ?? lastAmountFor((p.data?.days ?? []) as any, it.category, group);
        if (amount == null) { const [py, pm] = month === 1 ? [year - 1, 12] : [year, month - 1]; amount = await fetchMonth(py, pm).then((d) => lastAmountFor(d.days as any, it.category, group)).catch(() => null); }
        setSelDay(date); setQuick({ date, category: it.category, group, amount }); continue;
      }
      if (it.date === date) continue;
      report(await p.schedule(it, date, sc)); }
    setSelDay(date);
  }, [byKey, p, report, year, month]);
  const requestSchedule = useCallback((keys: string[], date: string, at: { x: number; y: number }) => {
    const its = keys.map((k) => byKey.get(k)).filter(Boolean) as Item[];
    if (its.some((i) => i.recurring && i.date !== date)) { setScope({ keys, date, at }); return; }
    scheduleKeys(keys, date, "month");
  }, [byKey, scheduleKeys]);
  const unscheduleKeys = useCallback(async (keys: string[]) => {
    for (const k of keys) { const it = byKey.get(k); if (!it || it.kind === "category" || !it.date) continue; report(await p.unschedule(it)); }
  }, [byKey, p, report]);

  const { drag, begin } = useDragDrop((keys, t: NonNullable<DropTarget>, at) => {
    if (t.kind === "day") requestSchedule(keys, t.date, at); else unscheduleKeys(keys);
  });
  const onDragStart = useCallback((e: React.PointerEvent, it: Item) => {
    if (locked) return;
    const keys = sel.includes(it.key) && sel.length > 1 ? sel : [it.key];
    begin(e, keys, keys.length > 1 ? `${keys.length} postes` : it.name);
  }, [begin, sel, locked]);

  const pickDay = useCallback((date: string, at?: { x: number; y: number }) => {
    if (!picking) return false;
    const keys = picking; setPicking(null);
    requestSchedule(keys, date, at ?? { x: window.innerWidth / 2, y: window.innerHeight / 3 });
    return true;
  }, [picking, requestSchedule]);
  useEffect(() => { if (!picking) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") setPicking(null); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [picking]);

  const onPay = useCallback(async (it: Item, paid: boolean) => report(await (paid ? p.pay(it) : p.unpay(it))), [p, report]);
  const onAmount = useCallback(async (it: Item, v: number) => report(await p.setAmount(it, v)), [p, report]);
  const onFix = useCallback(async (it: Item) => report(await (it.double != null ? p.fixDouble(it) : p.skipUsual(it))), [p, report]);

  if (p.error && !p.cal) return <ErrorState message={p.error} onRetry={() => p.reload()} />;
  if (!p.cal || !p.model) return <PlannerSkeleton />;
  const cal = p.cal; const m = p.model;
  const first = new Date(year, month - 1, 1); const lead = (first.getDay() + 6) % 7;
  const nav = (d: number) => { const i = year * 12 + month - 1 + d; onMonth(Math.floor(i / 12), (i % 12) + 1); };

  const panel = (
    <PostesPanel m={m} revenue={revenue} sel={sel} color={color} onSelect={onSelect} onPay={onPay} onAmount={locked ? undefined : onAmount} onDragStart={onDragStart} drop={!!drag}
      onFix={locked ? undefined : onFix} onAdd={locked ? undefined : addTo} onAddPlanned={() => openDay({ date: selDay })} />
  );

  return (
    <RevenueContext.Provider value={revenue}>
    <div className="planner space-y-4" data-focus={focus}>
      <StatementHeader t={cal.totals} focus={highlight} onFocus={setHighlight} intro={locked ? undefined : intro} people={people} onPerson={locked ? undefined : (o) => addTo("revenus", o)} onIncome={locked ? undefined : () => addTo("revenus")} />

      <div className="planner-toolbar">
        <div className="flex items-center gap-1">
          <h2 className="planner-month">{MONTH_LABELS[month - 1]} {year}</h2>
          <Button variant="ghost" aria-label="Mois précédent" onClick={() => nav(-1)}>‹</Button>
          <Button variant="ghost" aria-label="Mois suivant" onClick={() => nav(1)}>›</Button>
          {header}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="planner-seg" role="radiogroup" aria-label="Affichage">
            {(["calendrier", "liste"] as const).map((v) => <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => chooseView(v)}>{v === "calendrier" ? "Calendrier" : "Liste"}</button>)}
          </div>
          <Button className="lg:hidden" onClick={() => setPostes(true)} aria-haspopup="dialog">Postes</Button>
          <Button data-edit className="hidden sm:inline-flex" onClick={() => setSheet({ open: true, initial: null })}>Ajouter une dépense</Button>
        </div>
      </div>

      <Upcoming items={m.upcoming} today={p.today} color={color} onPick={(it) => { setSel([it.key]); if (it.date) setSelDay(it.date); }} />

      {picking && (
        <div role="status" className="planner-picking">
          Choisissez un jour pour {picking.length > 1 ? `${picking.length} postes` : <strong className="font-medium">{byKey.get(picking[0])?.name}</strong>}
          <button type="button" className="underline ml-2" onClick={() => setPicking(null)}>Annuler</button>
        </div>
      )}

      {selected.length > 0 && !picking && !locked && (
        <ActionBar items={selected} selDay={selDay} onClear={() => setSel([])}
          onPlan={() => setPicking(sel)} onPlanHere={() => requestSchedule(sel, selDay, { x: window.innerWidth / 2, y: 200 })}
          onPaid={async () => { for (const it of selected) if (it.status !== "paid" && (it.kind === "fixed" || it.kind === "planned" || it.usual != null)) report(await p.pay(it)); setSel([]); }}
          onUnschedule={() => { unscheduleKeys(sel); setSel([]); }}
          onDelete={async () => { for (const it of selected) if (it.kind === "planned" || it.kind === "entry") report(await p.removeItem(it)); setSel([]); }} />
      )}

      {view === "liste" ? (
        <ListView m={m} revenue={revenue} filter={filter} setFilter={setFilter} color={color} onPay={onPay} onAmount={locked ? undefined : onAmount} />
      ) : (
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8 lg:items-start">
          <aside className="hidden lg:block lg:order-2 lg:sticky lg:top-[calc(var(--header-h,0px)+1.5rem)] lg:max-h-[calc(100vh-var(--header-h,0px)-3rem)] lg:overflow-auto planner-aside" aria-label="Postes du mois">{panel}</aside>
          <div className="space-y-6 min-w-0 lg:order-1">
            <MonthGrid days={cal.days.map((d) => d.date)} lead={lead} byDay={m.byDay} highlight={highlight} today={p.today} selDay={selDay} sel={sel} quick={quick} picking={!!picking} dragging={!!drag}
              color={color} cats={p.ctx.cats} year={year} month={month}
              onDay={(date, e) => { if (pickDay(date, { x: e.clientX, y: e.clientY })) return; setSelDay(date); setSel([]); if (!locked) openDay({ date }); }}
              onDayKey={(date) => { if (pickDay(date)) return; setSelDay(date); if (!locked) openDay({ date }); }}
              onMoveSel={(d) => { const n = addDays(selDay, d); if (n.startsWith(prefix)) setSelDay(n); }}
              onSelect={onSelect} onDragStart={onDragStart}
              onQuickSave={async (q) => { const date = quick!.date; setQuick(null); report(await p.quickAdd({ ...q, date })); }} onQuickClose={() => setQuick(null)} onQuickNew={() => addTo()} />
            <WeekStrip selDay={selDay} prefix={prefix} byDay={m.byDay} today={p.today} onPick={(d) => { if (pickDay(d)) return; if (!d.startsWith(prefix)) { const [y, mm] = d.split("-").map(Number); onMonth(y, mm); } setSelDay(d); }} />
            <DayPanel date={selDay} items={m.byDay.get(selDay) ?? []} sel={sel} color={color} today={p.today} onSelect={onSelect} onPay={onPay} onAmount={locked ? undefined : onAmount}
              unscheduled={m.panel.a_planifier} onAddItem={(it) => requestSchedule([it.key], selDay, { x: window.innerWidth / 2, y: 240 })}
              onQuick={() => openDay({ date: selDay })} onFull={() => addTo()}
              onEdit={(it) => { const e = p.data?.days.find((d) => d.id === it.ref.entryId); if (e) setSheet({ open: true, initial: e as DayEntry }); }}
              onRemove={async (it) => report(await p.removeItem(it))} />
          </div>
        </div>
      )}

      {/* Tablette : tiroir ; mobile : feuille du bas */}
      {postes && createPortal(
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Postes du mois">
          <button type="button" className="absolute inset-0 bg-ink/30" aria-label="Fermer" onClick={() => setPostes(false)} />
          <div className="planner-drawer">
            <div className="flex items-center justify-between px-4 py-3 border-b border-line"><h2 className="text-h3">Postes</h2><Button variant="ghost" onClick={() => setPostes(false)}>Fermer</Button></div>
            <div className="overflow-auto p-4">
              {panel}
              {selected.length > 0 && !locked && <div className="sticky bottom-0 bg-surface pt-3"><Button variant="primary" className="w-full" onClick={() => { requestSchedule(sel, selDay, { x: window.innerWidth / 2, y: 200 }); setPostes(false); }}>Planifier le {dayLabel(selDay, { day: "numeric", month: "long" })}</Button></div>}
            </div>
          </div>
        </div>, document.body)}

      {scope && <ScopeChoice name={scope.keys.length > 1 ? `${scope.keys.length} postes` : byKey.get(scope.keys[0])?.name ?? ""} date={scope.date} at={scope.at}
        onPick={(s) => { const x = scope; setScope(null); scheduleKeys(x.keys, x.date, s); setSel([]); }} onCancel={() => setScope(null)} />}

      {drag && typeof document !== "undefined" && createPortal(
        <div className={`planner-ghost ${reducedMotion() ? "" : "is-lifted"}`} style={{ transform: `translate3d(${drag.x + 10}px, ${drag.y + 8}px, 0)` }} aria-hidden="true">
          {drag.label}{drag.target?.kind === "day" ? ` → ${dayNum(drag.target.date)}` : drag.target?.kind === "list" ? " → à planifier" : ""}
        </div>, document.body)}

      <EntrySheet open={sheet.open} date={selDay} initial={sheet.initial} start={sheet.start} owner={sheet.owner} today={p.today} onCreate={p.ctx.createCategory} cats={p.ctx.cats} usage={{}} projects={p.ctx.projects} accounts={p.ctx.accounts}
        onClose={() => setSheet({ open: false, initial: null })}
        onSubmit={async (e, next) => {
          if (sheet.initial) { const err = await p.update(sheet.initial, e); if (err) return err; setSheet({ open: false, initial: null }); return null; }
          // Jour à venir : prévu (compté comme attendu), pas déjà reçu ou payé
          (e.date > p.today ? p.createPlanned({ date: e.date, name: e.note || e.category, group: e.group, category: e.category, amount: e.amount, projectId: e.projectId ?? null }) : p.addEntry(e)).then(report); if (!next) setSheet({ open: false, initial: null }); return null;
        }}>
        {renderExtra ? (cat, amount) => renderExtra(cat, amount, selDay) : undefined}
      </EntrySheet>
    </div>
    </RevenueContext.Provider>
  );
}

// ---------------------------------------------------------------------------------------------------------------
const ADD_LABEL: Partial<Record<Section, string>> = { revenus: "Revenu", fixes: "Charge fixe", variables: "Dépense" };
function PostesPanel({ m, revenue, sel, color, onSelect, onPay, onAmount, onDragStart, drop, onFix, onAdd, onAddPlanned }: {
  m: NonNullable<P["model"]>; revenue: RevenueOwners | null; sel: string[]; color: (it: Item) => string; onSelect: (it: Item, e: React.MouseEvent) => void; onPay: (it: Item, paid: boolean) => void;
  onAmount?: (it: Item, v: number) => void; onDragStart: (e: React.PointerEvent, it: Item) => void; drop: boolean; onFix?: (it: Item) => void; onAdd?: (g: EntryGroup, owner?: Owner) => void; onAddPlanned: () => void;
}) {
  return (
    <div data-drop-list className={`planner-panel ${drop ? "is-drop-zone" : ""}`}>
      {SECTIONS.map((s) => <PanelSection key={s} s={s} total={m.totals[s]} onFix={onFix} onAdd={onAdd} revenue={s === "revenus" ? revenue : null} items={m.panel[s]} sel={sel} color={color} onSelect={onSelect} onPay={onPay} onAmount={onAmount} onDragStart={onDragStart} />)}
      <button type="button" data-edit className="text-small text-muted hover:text-ink px-2 py-2" onClick={onAddPlanned}>+ Prévoir une dépense</button>
      {drop && <p className="text-caption text-muted px-2 pb-2">À planifier</p>}
    </div>
  );
}
/** Plusieurs paiements sous le même intitulé : le total, une coche pour tous, le détail en dépliant. */
function NameRow({ g, color, total, onPay, children }: { g: NameGroup<Item>; color: string; total: number; onPay: (it: Item, paid: boolean) => void; children: React.ReactNode }) {
  const payable = g.items.filter((i) => i.kind === "fixed" || i.kind === "planned"); const paid = g.items.every((i) => i.status === "paid"); const late = g.items.some((i) => i.overdue);
  const all = async (on: boolean) => { for (const i of payable) if ((i.status === "paid") !== on) await onPay(i, on); };
  return (
    <li className="list-none"><details className="planner-names">
      <summary className={`planner-row group ${paid ? "is-paid" : ""}`}>
        <span className="planner-handle is-fold" aria-hidden="true">›</span>
        {payable.length ? <input type="checkbox" data-edit className="planner-check" checked={paid} aria-label={`${g.name} payé, ${g.items.length} paiements`} onClick={(e) => e.stopPropagation()} onChange={(e) => all(e.target.checked)} /> : <span className="w-4 shrink-0" aria-hidden="true" />}
        <span className="h-4 w-[3px] rounded-full shrink-0" style={{ background: color }} aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{g.name} <span className="text-caption text-muted tabular-nums">× {g.items.length}</span></span>
        <span className="text-small tabular-nums"><Amount value={total} digits={dg(total)} subtle /></span>
        <StatusMark status={paid ? "paid" : "planned"} overdue={late} />
      </summary>
      <ul>{children}</ul>
    </details></li>
  );
}
const PanelSection = memo(function PanelSection({ s, total, revenue, items, sel, color, onSelect, onPay, onAmount, onDragStart, onFix, onAdd }: {
  s: Section; /** chiffre de la synthèse */ total: number | null; onFix?: (it: Item) => void; onAdd?: (g: EntryGroup, owner?: Owner) => void; revenue: RevenueOwners | null; items: Item[]; sel: string[]; color: (it: Item) => string; onSelect: (it: Item, e: React.MouseEvent) => void; onPay: (it: Item, paid: boolean) => void;
  onAmount?: (it: Item, v: number) => void; onDragStart: (e: React.PointerEvent, it: Item) => void;
}) {
  // Catégories sans montant : regroupées sur une ligne (rien n'est caché, la liste reste lisible)
  const none = (i: Item) => i.kind === "category" && i.amount === 0 && i.usual == null;
  const zero = items.filter(none), shown = items.filter((i) => !none(i));
  const trail = (it: Item) => (!onFix ? undefined : it.double != null ? <Button variant="ghost" size="sm" aria-label={`Retirer le double de ${it.name}`} onClick={() => onFix(it)}>Retirer</Button>
    : it.kind === "category" && it.usual != null && it.amount === 0 ? <Button variant="ghost" size="sm" className="planner-skip" aria-label={`${it.name} : pas ce mois-ci`} title="Pas ce mois-ci" onClick={() => onFix(it)}>×</Button> : undefined);
  const row = (it: Item) => <ItemRow key={it.key} it={it.double != null ? { ...it, name: `${it.name} · compté deux fois` } : it} color={color(it)} selected={sel.includes(it.key)} onSelect={onSelect} onPay={onPay} onAmount={onAmount} onDragStart={onDragStart} showDate={s !== "a_planifier"} trailing={trail(it)} />;
  const sum = (l: Item[]) => l.reduce((a, i) => a + shownAmount(i), 0);
  // Même intitulé : une ligne au total, les paiements dessous (revenus et variables n'ont déjà qu'une ligne par nom)
  const names = s === "fixes" || s === "planifiees" ? byName(shown) : null; const count = names ? names.length + zero.length : items.length;
  const add = ADD_LABEL[s] && onAdd ? (who?: string, owner?: Owner) => <button type="button" data-edit className="planner-addrow" aria-label={`Ajouter : ${ADD_LABEL[s]!.toLowerCase()}${who ? `, ${who}` : ""}`} onClick={() => onAdd(s as EntryGroup, owner)}>+ {ADD_LABEL[s]}</button> : null;
  if (!items.length && !add) return null; // « Planifiées », « À planifier » : seulement s'il y en a
  return (
    <details open className="planner-section">
      <summary><span>{SECTION_LABEL[s]}{items.length > 0 && <> <span className="text-muted font-normal tabular-nums">{count}</span></>}</span><span className="planner-sectiontotal">{total == null || (!items.length && !total) ? "—" : <Amount value={total} digits={0} subtle />}</span></summary>
      {revenue ? revenue.group(items, (it) => it.category).map((g) => (
        <section key={g.owner ?? "both"} aria-label={`Revenus, ${g.name}`} className="revenue-group">
          <RevenueHead owner={g.owner} name={g.name} total={g.items.length ? sum(g.items) : undefined} />
          {g.items.length > 0 && <ul>{g.items.map((it) => row(it.kind === "category" ? { ...it, name: revenue.short(it.category) } : it))}</ul>}
          {g.owner && add?.(g.name, g.owner)}
        </section>
      )) : (
        <>
          {items.length > 0 && <ul>
            {names ? names.map((g) => (g.items.length === 1 ? row(g.items[0]) : <NameRow key={g.key} g={g} color={color(g.items[0])} total={sum(g.items)} onPay={onPay}>{g.items.map(row)}</NameRow>)) : shown.map(row)}
            {zero.length > 0 && (
              <li className="list-none">
                <details className="planner-zero">
                  <summary>{zero.length} catégorie{zero.length > 1 ? "s" : ""} sans {s === "revenus" ? "revenu" : "dépense"}</summary>
                  <ul>{zero.map(row)}</ul>
                </details>
              </li>
            )}
          </ul>}
          {add?.()}
        </>
      )}
    </details>
  );
});

// ---------------------------------------------------------------------------------------------------------------
const MonthGrid = memo(function MonthGrid({ days, lead, byDay, highlight, today, selDay, sel, quick, picking, dragging, color, cats, year, month, onDay, onDayKey, onMoveSel, onSelect, onDragStart, onQuickSave, onQuickClose, onQuickNew }: {
  days: string[]; lead: number; byDay: Map<string, Item[]>; highlight: Focus; today: string; selDay: string; sel: string[]; quick: { date: string; category?: string; group?: any; amount?: number | null } | null; picking: boolean; dragging: boolean;
  color: (it: Item) => string; cats: { name: string; group: string; archived?: boolean }[]; year: number; month: number;
  onDay: (date: string, e: React.MouseEvent) => void; onDayKey: (date: string) => void; onMoveSel: (d: number) => void; onSelect: (it: Item, e: React.MouseEvent) => void;
  onDragStart: (e: React.PointerEvent, it: Item) => void; onQuickSave: (q: { amount: number; category: string; group: "revenus" | "fixes" | "variables" }) => void; onQuickClose: () => void; onQuickNew: () => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!picking) return; (grid.current?.querySelector(`[data-drop-day="${selDay}"]`) as HTMLElement | null)?.focus(); }, [picking, selDay]);
  return (
    <div ref={grid} role="grid" aria-label={`Calendrier de ${MONTH_LABELS[month - 1]} ${year}`} className={`planner-grid hidden md:grid ${picking ? "is-picking" : ""} ${dragging ? "is-drop-zone" : ""}`}
      onKeyDown={(e) => {
        if ((e.target as HTMLElement).closest(".planner-quick")) return;
        const k = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[e.key];
        if (k) { e.preventDefault(); onMoveSel(k); setTimeout(() => (grid.current?.querySelector('[aria-selected="true"]') as HTMLElement | null)?.focus(), 0); }
      }}>
      <div role="row" className="contents">{WD.map((d, i) => <div key={d} role="columnheader" className={`planner-wd ${i >= 5 ? "is-weekend" : ""}`}>{d}</div>)}</div>
      {Array.from({ length: lead }, (_, i) => <div key={`l${i}`} className="planner-day is-outside" aria-hidden="true" />)}
      {days.map((date, i) => {
        const items = byDay.get(date) ?? []; const wd = (lead + i) % 7;
        const out = items.filter((x) => x.group !== "revenus"); const total = out.reduce((a, x) => a + (x.paidAmount ?? x.amount), 0);
        const allPaid = items.length > 0 && items.every((x) => x.status === "paid"); const late = items.some((x) => x.overdue);
        const isSel = date === selDay;
        const plannedAhead = date >= today && items.some((x) => x.status !== "paid");
        const quiet = date < today && items.length === 0;
        return (
          <div key={date} role="gridcell" aria-selected={isSel} tabIndex={isSel ? 0 : -1} data-drop-day={date}
            aria-label={`${dayLabel(date, { weekday: "long", day: "numeric", month: "long" })}${items.length ? `, ${items.length} poste${items.length > 1 ? "s" : ""}` : ""}${late ? ", en retard" : ""}`}
            className={`planner-day ${wd >= 5 ? "is-weekend" : ""} ${isSel ? "is-selected" : ""} ${quiet ? "is-quiet" : ""}`}
            onClick={(e) => onDay(date, e)} onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && e.currentTarget === e.target) { e.preventDefault(); onDayKey(date); } }}>
            <div className="flex items-center justify-between gap-1">
              <span className={`planner-num ${date === today ? "is-today" : ""} ${plannedAhead && date !== today ? "is-ahead" : ""}`}>{dayNum(date)}</span>
              <span className="flex items-center gap-1">
                {total > 0 && out.length > 1 && <span className="planner-daytotal"><Amount value={total} digits={dg(total)} /></span>}
                {late ? <span className="planner-overdue static" title="En retard" /> : allPaid ? <span className="text-caption text-muted" title="Tout est payé" aria-hidden="true">✓</span> : null}
              </span>
            </div>
            <div className="mt-1 flex flex-col gap-1">
              {items.slice(0, MAX_CHIPS).map((it) => <Chip key={it.key} it={it} color={color(it)} selected={sel.includes(it.key)} dim={!inFocus(it, highlight)} onSelect={onSelect} onDragStart={onDragStart} />)}
              {items.length > MAX_CHIPS && <span className="planner-more">+{items.length - MAX_CHIPS} autre{items.length - MAX_CHIPS > 1 ? "s" : ""}</span>}
            </div>
            <span className="planner-add" data-edit aria-hidden="true">+</span>
            {quick?.date === date && <QuickEntry date={date} future={date > today} cats={cats} initialCategory={quick.category} initialGroup={quick.group} initialAmount={quick.amount} onSave={onQuickSave} onClose={onQuickClose} onNew={onQuickNew} />}
          </div>
        );
      })}
      {Array.from({ length: (7 - ((lead + days.length) % 7)) % 7 }, (_, i) => <div key={`t${i}`} className="planner-day is-outside" aria-hidden="true" />)}
    </div>
  );
});

// Mobile : bande de la semaine (glisser à gauche / à droite pour changer de semaine)
function WeekStrip({ selDay, prefix, byDay, today, onPick }: { selDay: string; prefix: string; byDay: Map<string, Item[]>; today: string; onPick: (d: string) => void }) {
  const [y, m, d] = selDay.split("-").map(Number); const d0 = new Date(y, m - 1, d); d0.setDate(d0.getDate() - ((d0.getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => { const x = new Date(d0); x.setDate(x.getDate() + i); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; });
  const x0 = useRef<number | null>(null);
  return (
    <div className="md:hidden flex items-center gap-1">
      <Button variant="ghost" aria-label="Semaine précédente" onClick={() => onPick(addDays(selDay, -7))}>‹</Button>
      <div role="listbox" aria-label="Semaine" className="grid grid-cols-7 gap-1 flex-1" onTouchStart={(e) => { x0.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - (x0.current ?? 0); if (Math.abs(dx) > 50) onPick(addDays(selDay, dx < 0 ? 7 : -7)); }}>
        {week.map((s, i) => { const items = byDay.get(s) ?? []; const late = items.some((x) => x.overdue); const out = items.filter((x) => x.group !== "revenus");
          return (
            <button key={s} type="button" role="option" aria-selected={s === selDay} data-drop-day={s} onClick={() => onPick(s)} className={`planner-weekday ${s === selDay ? "is-selected" : ""} ${!s.startsWith(prefix) ? "opacity-60" : ""}`}>
              <span className="text-caption text-muted">{WD[i].slice(0, 1)}</span>
              <span className={`planner-num ${s === today ? "is-today" : ""}`}>{dayNum(s)}</span>
              <span className="text-[10px] tabular-nums text-muted min-h-[14px]">{out.length ? <Amount value={out.reduce((a, x) => a + (x.paidAmount ?? x.amount), 0)} digits={0} /> : ""}</span>
              <span className="h-1.5 flex gap-0.5">{late ? <span className="planner-overdue static" /> : items.length ? <span className="h-1 w-1 rounded-full bg-gray-400" /> : null}</span>
            </button>); })}
      </div>
      <Button variant="ghost" aria-label="Semaine suivante" onClick={() => onPick(addDays(selDay, 7))}>›</Button>
    </div>
  );
}

// Détail du jour sélectionné : postes (payé d'un clic, montant sur place), ajout d'un poste à planifier ou d'une dépense
function DayPanel({ date, items, sel, color, today, unscheduled, onSelect, onPay, onAmount, onAddItem, onQuick, onFull, onEdit, onRemove }: {
  date: string; items: Item[]; sel: string[]; color: (it: Item) => string; today: string; unscheduled: Item[];
  onSelect: (it: Item, e: React.MouseEvent) => void; onPay: (it: Item, paid: boolean) => void; onAmount?: (it: Item, v: number) => void;
  onAddItem: (it: Item) => void; onQuick: () => void; onFull: () => void; onEdit: (it: Item) => void; onRemove: (it: Item) => void;
}) {
  const [adding, setAdding] = useState(false);
  useEffect(() => setAdding(false), [date]);
  const total = items.filter((x) => x.group !== "revenus").reduce((a, x) => a + (x.paidAmount ?? x.amount), 0);
  return (
    <section aria-label="Jour sélectionné" className="planner-daypanel">
      <header className="flex items-center justify-between gap-3 py-2.5 border-b border-line">
        <h3 className="text-sm font-medium first-letter:uppercase">{dayLabel(date, { weekday: "long", day: "numeric", month: "long" })}{date > today && <span className="text-caption text-muted font-normal"> · à venir</span>}</h3>
        <span className="flex items-center gap-2">
          {total > 0 && <span className="text-small tabular-nums text-muted"><Amount value={total} /></span>}
          <Button data-edit size="sm" onClick={() => setAdding((a) => !a)} aria-expanded={adding}>Ajouter</Button>
        </span>
      </header>
      {adding && (
        <div className="py-3 border-b border-line space-y-2">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" onClick={() => { setAdding(false); onQuick(); }}>{date > today ? "Prévoir une dépense" : "Dépense rapide"}</Button>
            <Button size="sm" onClick={() => { setAdding(false); onFull(); }}>Saisie complète</Button>
          </div>
          {unscheduled.length > 0 && (<>
            <p className="text-caption text-muted">Ou planifier ce jour :</p>
            <ul className="flex flex-wrap gap-1.5">{unscheduled.map((it) => <li key={it.key}><button type="button" className="planner-chip is-planned" style={{ "--chip-c": color(it) } as React.CSSProperties} onClick={() => { setAdding(false); onAddItem(it); }}><span className="truncate">{it.name}</span><span className="tabular-nums"><Amount value={it.amount} digits={dg(it.amount)} /></span></button></li>)}</ul>
          </>)}
        </div>
      )}
      {items.length === 0 ? <button type="button" data-edit className="planner-dayempty" onClick={onQuick}>+ {date > today ? "Prévoir une dépense ce jour" : "Dépense ce jour"}</button> : (
        <ul className="divide-y divide-line">
          {items.map((it) => (
            <ItemRow key={it.key} it={it} color={color(it)} selected={sel.includes(it.key)} onSelect={onSelect} onPay={onPay} onAmount={onAmount}
              trailing={it.kind === "entry" ? <><Button variant="ghost" size="sm" aria-label={`Modifier ${it.name}`} onClick={() => onEdit(it)}>✎</Button><Button variant="ghost" size="sm" aria-label={`Supprimer ${it.name}`} onClick={() => onRemove(it)}>×</Button></>
                : it.kind === "planned" ? <Button variant="ghost" size="sm" aria-label={`Supprimer ${it.name}`} onClick={() => onRemove(it)}>×</Button> : undefined} />
          ))}
        </ul>
      )}
    </section>
  );
}

// « À venir » : les 7 prochains jours
function Upcoming({ items, today, color, onPick }: { items: Item[]; today: string; color: (it: Item) => string; onPick: (it: Item) => void }) {
  if (!items.length) return null;
  return (
    <section aria-label="À venir (7 jours)" className="planner-upcoming">
      <h3 className="text-caption text-muted shrink-0">À venir</h3>
      <ul className="flex gap-2 overflow-x-auto">{items.map((it) => (
        <li key={it.key} className="shrink-0"><button type="button" className="planner-chip is-planned" style={{ "--chip-c": color(it) } as React.CSSProperties} onClick={() => onPick(it)}>
          <span className="text-muted">{it.date === today ? "Auj." : dayLabel(it.date!)}</span><span className="truncate max-w-[10rem]">{it.name}</span><span className="tabular-nums"><Amount value={it.amount} digits={dg(it.amount)} /></span>
        </button></li>))}</ul>
    </section>
  );
}

function ActionBar({ items, selDay, onClear, onPlan, onPlanHere, onPaid, onUnschedule, onDelete }: {
  items: Item[]; selDay: string; onClear: () => void; onPlan: () => void; onPlanHere: () => void; onPaid: () => void; onUnschedule: () => void; onDelete: () => void;
}) {
  const movable = items.some((i) => i.draggable && i.kind !== "category");
  const payable = items.some((i) => i.status !== "paid" && (i.kind === "fixed" || i.kind === "planned" || i.usual != null));
  const unsched = items.some((i) => i.date && i.status !== "paid" && i.kind !== "entry" && i.kind !== "category");
  const deletable = items.some((i) => i.kind === "planned" || i.kind === "entry");
  return (
    <div role="toolbar" aria-label="Actions sur la sélection" className="planner-actions">
      <span className="text-small">{items.length === 1 ? items[0].name : `${items.length} postes`}</span>
      <span className="flex flex-wrap gap-1.5">
        {movable && <Button size="sm" onClick={onPlan}>Planifier…</Button>}
        {movable && <Button size="sm" onClick={onPlanHere}>Le {dayNum(selDay)}</Button>}
        {payable && <Button size="sm" onClick={onPaid}>Payé</Button>}
        {unsched && <Button size="sm" onClick={onUnschedule}>À planifier</Button>}
        {deletable && <Button size="sm" variant="ghost" onClick={onDelete}>Supprimer</Button>}
        <Button size="sm" variant="ghost" onClick={onClear} aria-label="Effacer la sélection">×</Button>
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
function ListView({ m, revenue, filter, setFilter, color, onPay, onAmount }: { m: NonNullable<P["model"]>; revenue: RevenueOwners | null; filter: Filter; setFilter: (f: Filter) => void; color: (it: Item) => string;
  onPay: (it: Item, paid: boolean) => void; onAmount?: (it: Item, v: number) => void }) {
  const STATUS = { planned: "Prévu", paid: "Payé", unscheduled: "À planifier", info: "" } as const;
  return (
    <section aria-label="Liste du mois" className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Filtrer">
        {FILTERS.map((f) => <button key={f.id} type="button" role="radio" aria-checked={filter === f.id} onClick={() => setFilter(f.id)} className={`planner-filter ${filter === f.id ? "is-on" : ""}`}>{f.label}</button>)}
      </div>
      <div className="planner-table overflow-x-auto">
        <table className="w-full text-small">
          <thead><tr><th scope="col" className="text-left">Poste</th><th scope="col" className="text-left">Date</th><th scope="col">Prévu</th><th scope="col">Payé</th><th scope="col">Écart</th><th scope="col" className="text-left">Statut</th></tr></thead>
          {m.list.groups.map((g) => {
            const rows = g.rows.filter((r) => r.filter.includes(filter));
            return (
              <tbody key={g.id}>
                <tr className="planner-group"><th scope="rowgroup" colSpan={6} className="text-left">{g.label} <span className="text-muted font-normal">· {rows.length}{rows.length !== g.count ? ` sur ${g.count}` : ""}</span></th></tr>
                {rows.length === 0 && <tr><td colSpan={6} className="text-muted">Aucun poste pour ce filtre.</td></tr>}
                {(g.id === "revenus" && revenue ? revenue.group(rows, (r) => r.item?.category ?? "").flatMap((x) => [{ head: x }, ...x.items]) : g.id === "fixes" ? byName(rows).flatMap((x) => (x.items.length > 1 ? [{ sum: x }, ...x.items] : x.items)) : rows).map((r) => ("head" in r ? (
                  <tr key={`h-${r.head.owner}`} className="revenue-row"><td colSpan={6} className="text-left"><RevenueHead owner={r.head.owner} name={r.head.name} /></td></tr>
                ) : "sum" in r ? <SumRow key={r.sum.key} g={r.sum} /> : (
                  <tr key={r.key} className={r.status === "info" ? "text-muted" : ""}>
                    <td className="text-left"><span className="flex items-center gap-2 min-w-0">
                      {r.item && (r.item.kind === "fixed" || r.item.kind === "planned") ? <input type="checkbox" data-edit className="planner-check" checked={r.status === "paid"} aria-label={`${r.name} payé`} onChange={(e) => onPay(r.item!, e.target.checked)} /> : <span className="w-4" />}
                      {r.item && <span className="h-3.5 w-[3px] rounded-full shrink-0" style={{ background: color(r.item) }} aria-hidden="true" />}
                      <span className="truncate">{g.id === "revenus" && revenue && r.item?.kind === "category" ? revenue.short(r.name) : r.name}</span></span></td>
                    <td className="text-left text-muted">{r.date ? dayLabel(r.date) : r.status === "info" || r.item?.kind === "category" ? "" : "—"}</td>
                    <td className="tabular-nums">{r.planned == null ? "" : onAmount && r.item?.editableAmount && r.status !== "paid" ? <AmountCell it={r.item} v={r.planned} onAmount={onAmount} /> : <Amount value={r.planned} />}</td>
                    <td className="tabular-nums">{r.paid == null ? "" : <Amount value={r.paid} />}</td>
                    <td className={`tabular-nums ${r.diff != null && r.diff > 0.004 ? "text-negative" : ""}`}>{r.diff == null || Math.abs(r.diff) < 0.005 ? "" : <Amount value={r.diff} />}</td>
                    <td className="text-left">{r.status !== "info" && r.item?.kind !== "category" && r.item?.kind !== "entry" && <span className={`planner-status is-${r.status}`}>{STATUS[r.status]}</span>}</td>
                  </tr>
                )))}
                <tr className="planner-subtotal"><td colSpan={4} className="text-left">{g.subtotalLabel}</td><td className="tabular-nums" colSpan={2}>{g.subtotal == null ? "—" : <Amount value={g.subtotal} />}</td></tr>
              </tbody>
            );
          })}
          <tfoot><tr><th scope="row" colSpan={4} className="text-left">Reste à dépenser</th><td colSpan={2} className={`tabular-nums font-semibold ${m.list.total != null && m.list.total < 0 ? "text-negative" : ""}`}>{m.list.total == null ? "—" : <Amount value={m.list.total} />}</td></tr></tfoot>
        </table>
      </div>
      <p className="text-caption text-muted">Sous-totaux = chiffres de la barre de synthèse. Reste = revenus − charges fixes − dépenses planifiées non payées − variables − épargne prévue.</p>
    </section>
  );
}
/** Liste : total des paiements d'un même intitulé, au-dessus de son détail. */
function SumRow({ g }: { g: NameGroup<ListRow> }) {
  const add = (f: (r: ListRow) => number | null) => { const v = g.items.map(f).filter((x): x is number => x != null); return v.length ? v.reduce((a, x) => a + x, 0) : null; }; const planned = add((r) => r.planned), paid = add((r) => r.paid);
  return <tr className="planner-sumrow"><td colSpan={2} className="text-left">{g.name} <span className="text-muted font-normal">× {g.items.length}</span></td><td className="tabular-nums">{planned != null && <Amount value={planned} />}</td><td className="tabular-nums">{paid != null && <Amount value={paid} />}</td><td colSpan={2} /></tr>;
}
function AmountCell({ it, v, onAmount }: { it: Item; v: number; onAmount: (it: Item, v: number) => void }) {
  const [edit, setEdit] = useState(false);
  if (!edit) return <button type="button" className="tabular-nums hover:underline" onClick={() => setEdit(true)} aria-label={`Modifier le montant de ${it.name}`}><Amount value={v} /></button>;
  return <input autoFocus inputMode="decimal" defaultValue={String(v).replace(".", ",")} aria-label={`Montant de ${it.name}`} className="w-24 text-right tabular-nums border border-line rounded px-1"
    onKeyDown={(e) => { if (e.key === "Escape") setEdit(false); if (e.key === "Enter") { const n = Number((e.target as HTMLInputElement).value.replace(",", ".")); setEdit(false); if (n > 0) onAmount(it, n); } }}
    onBlur={(e) => { const n = Number(e.target.value.replace(",", ".")); setEdit(false); if (n > 0 && Math.abs(n - v) > 0.004) onAmount(it, n); }} />;
}

// Squelette de même géométrie que la page (aucun décalage à l'arrivée des données)
function PlannerSkeleton() {
  return (
    <div className="planner space-y-6" aria-busy="true"><span className="sr-only">Chargement…</span>
      <div className="statement"><div className="h-4 w-32 rounded bg-gray-100" /><div className="mt-2 h-11 w-56 rounded bg-gray-100" /><div className="mt-4 h-5 w-full max-w-xl rounded bg-gray-100" /><div className="statement-pace" /></div>
      <div className="planner-toolbar"><div className="h-7 w-40 rounded bg-gray-100" /><div className="h-8 w-48 rounded bg-gray-100" /></div>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8"><div className="hidden md:block h-[33rem] rounded-lg bg-gray-50 border border-line" /><div className="hidden lg:block h-[33rem] rounded-lg bg-gray-50" /></div>
    </div>
  );
}
