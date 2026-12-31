"use client";
// Planificateur : postes du mois + actions (planifier, déplacer, ramener dans la liste, payer, montant, ajout rapide).
// Chaque action est optimiste (l'écran change tout de suite) et annulable (pile d'annulation : toast + Ctrl/Cmd+Z).
// En cas d'échec, l'état précédent revient et l'erreur est affichée.
import { useCallback, useEffect, useMemo, useRef } from "react";
import { errorOf, sendJson } from "@/lib/api";
import type { DayEntry } from "@/lib/calendar/month";
import { accountKey } from "@/lib/couple/client";
import { useActivePlan } from "@/lib/hooks/useActivePlan";
import { useCalendarContext } from "@/lib/hooks/useCalendarContext";
import { addToLine, fetchMonth, put, useCalendarMonth, type MonthData } from "@/lib/hooks/useCalendarMonth";
import { monthKey } from "@/lib/month";
import { planMonth } from "@/lib/plan/planVersions";
import { buildPlanner, type Item, type PlannedRow } from "@/lib/planner/model";

export type Scope = "month" | "future";
type Undo = { label: string; run: () => Promise<string | null>; /** compte où l'action a été faite : elle ne s'annule que là */ of: string };
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const tmpId = () => `tmp-${Math.random().toString(36).slice(2)}`;

// Pile d'annulation commune (Saisie et Plan > Ce mois partagent le même composant)
const undoStack: Undo[] = [];

export function usePlanner(year: number, month: number, notify: (text: string, tone?: "success" | "error" | "info", action?: { label: string; onClick: () => void }) => void) {
  const ctx = useCalendarContext();
  // Plan actif de l'année : épargne visée du mois = capacité d'épargne du mois selon sa répartition enregistrée
  const plan = useActivePlan(year);
  const planSavings = useMemo(() => (plan.version ? planMonth(plan.version, year, month).capacity : null), [plan.version, year, month]);
  const c = useCalendarMonth(year, month, { plannedSavings: ctx.plannedSavings, planSavings });
  const today = iso(new Date());
  const model = useMemo(() => (c.cal && c.data ? buildPlanner({ year, month, cal: c.cal, days: c.data.days as DayEntry[], lines: c.data.lines, planned: c.data.planned ?? [],
    contributions: c.data.contributions ?? [], goals: ctx.goals, categories: ctx.cats as any, today }) : null), [c.cal, c.data, ctx.goals, ctx.cats, year, month, today]);

  const patch = useCallback((f: (d: MonthData) => MonthData) => put(year, month, f), [year, month]);
  const resync = useCallback(() => fetchMonth(year, month, true).then(() => put(year, month, (d) => d)).catch(() => {}), [year, month]);

  /** Exécute une écriture : `apply` (optimiste) puis `call` ; `rollback` si échec. Enregistre l'annulation. */
  const run = useCallback(async (o: { apply?: () => void; rollback?: () => void; call: () => Promise<Response | null>; label?: string; undo?: Undo["run"]; after?: (r: Response) => Promise<void> | void }) => {
    o.apply?.();
    const r = await o.call().catch(() => null);
    if (!r?.ok) { o.rollback?.(); const m = await errorOf(r, "Enregistrement impossible"); notify(m, "error"); resync(); return m; }
    await o.after?.(r);
    if (o.label && o.undo) {
      const u: Undo = { label: o.label, run: o.undo, of: accountKey() };
      undoStack.push(u); if (undoStack.length > 50) undoStack.shift();
      notify(o.label, "success", { label: "Annuler", onClick: () => { if (u.of !== accountKey()) { notify("Revenez sur le compte modifié pour annuler", "info"); return; } const i = undoStack.lastIndexOf(u); if (i >= 0) undoStack.splice(i, 1); u.run(); } });
    }
    return null;
  }, [notify, resync]);

  const fixedOf = (it: Item) => c.data?.fixedCosts.find((f) => f.id === it.ref.fixedCostId) ?? null;
  const plannedOf = (it: Item) => c.data?.planned?.find((p) => p.id === it.ref.plannedId) ?? null;
  const key = monthKey(year, month);

  // ---- Charges fixes : exception du mois (jour, sans date, montant) ou « tous les mois suivants » ----
  const setFixedOverride = useCallback(async (fcId: string, next: Record<string, unknown> | null, label?: string): Promise<string | null> => {
    const f = c.data?.fixedCosts.find((x) => x.id === fcId); if (!f) return "Charge fixe introuvable";
    const before = (f.overrides as any)?.[key] ?? null;
    const setLocal = (o: any) => patch((d) => ({ ...d, fixedCosts: d.fixedCosts.map((x) => { if (x.id !== fcId) return x; const ov = { ...((x.overrides as any) ?? {}) }; if (o) ov[key] = o; else delete ov[key]; return { ...x, overrides: ov }; }) }));
    return run({ apply: () => setLocal(next), rollback: () => setLocal(before), call: () => sendJson(`/api/fixed-costs/${fcId}`, "PATCH", { scope: "month", year, month, override: next }),
      label, undo: () => setFixedOverride(fcId, before) });
  }, [c.data, key, patch, run, year, month]);

  const schedule = useCallback(async (it: Item, date: string, scope: Scope = "month"): Promise<string | null> => {
    const day = Number(date.slice(8));
    if (it.kind === "fixed") {
      const f = fixedOf(it); if (!f) return null;
      const cur = (f.overrides as any)?.[key] ?? {};
      if (scope === "month") { const { unscheduled: _u, ...rest } = cur; return setFixedOverride(f.id, { ...rest, day }, `${it.name} : le ${day}`); }
      // Tous les mois suivants : nouvelle version à partir de ce mois (l'historique payé reste intact)
      const beforeEnd = f.endDate;
      return run({ call: () => sendJson(`/api/fixed-costs/${f.id}`, "PATCH", { scope: "future", year, month, dayOfMonth: day }),
        after: async (r) => { const nf = await r.json(); await resync(); undoRef.current = nf; },
        label: `${it.name} : le ${day}, ce mois et les suivants`,
        undo: async () => { const nf = undoRef.current; if (!nf?.id || nf.id === f.id) { const e = await sendJson(`/api/fixed-costs/${f.id}`, "PATCH", { dayOfMonth: f.dayOfMonth }).catch(() => null); await resync(); return e?.ok ? null : "Annulation impossible"; }
          const e = await sendJson(`/api/fixed-costs/${nf.id}?annuler=1&precedente=${f.id}&fin=${beforeEnd ?? ""}`, "DELETE").catch(() => null); await resync(); return e?.ok ? null : await errorOf(e, "Annulation impossible"); } });
    }
    if (it.kind === "planned") {
      const p = plannedOf(it); if (!p) return null; const before = p.date;
      const setLocal = (dt: string | null) => patch((d) => ({ ...d, planned: (d.planned ?? []).map((x) => (x.id === p.id ? { ...x, date: dt } : x)) }));
      return run({ apply: () => setLocal(date), rollback: () => setLocal(before), call: () => sendJson(`/api/planned/${p.id}`, "PATCH", { date }),
        label: `${it.name} : le ${day}`, undo: () => sendJson(`/api/planned/${p.id}`, "PATCH", { date: before }).then((r) => { setLocal(before); return r.ok ? null : "Annulation impossible"; }) });
    }
    if (it.kind === "entry") {
      const e = c.data?.days.find((d) => d.id === it.ref.entryId); if (!e) return null; const before = e.date;
      const setLocal = (dt: string) => patch((d) => ({ ...d, days: d.days.map((x) => (x.id === e.id ? { ...x, date: dt } : x)) }));
      return run({ apply: () => setLocal(date), rollback: () => setLocal(before), call: () => sendJson(`/api/days/${e.id}`, "PATCH", { date }),
        label: `${e.category} déplacé au ${day}`, undo: () => sendJson(`/api/days/${e.id}`, "PATCH", { date: before }).then((r) => { setLocal(before); return r.ok ? null : "Annulation impossible"; }) });
    }
    return null;
  }, [c.data, key, patch, run, setFixedOverride, resync, year, month]); // eslint-disable-line react-hooks/exhaustive-deps
  const undoRef = useRef<any>(null);

  const unschedule = useCallback(async (it: Item): Promise<string | null> => {
    if (it.status === "paid") return "Déjà payé : annulez d'abord le paiement";
    if (it.kind === "fixed") { const f = fixedOf(it); if (!f) return null; const cur = (f.overrides as any)?.[key] ?? {}; const { day: _d, ...rest } = cur; return setFixedOverride(f.id, { ...rest, unscheduled: true }, `${it.name} : à planifier`); }
    if (it.kind === "planned") {
      const p = plannedOf(it); if (!p) return null; const before = p.date;
      const setLocal = (dt: string | null) => patch((d) => ({ ...d, planned: (d.planned ?? []).map((x) => (x.id === p.id ? { ...x, date: dt } : x)) }));
      return run({ apply: () => setLocal(null), rollback: () => setLocal(before), call: () => sendJson(`/api/planned/${p.id}`, "PATCH", { date: null }),
        label: `${it.name} : à planifier`, undo: () => sendJson(`/api/planned/${p.id}`, "PATCH", { date: before }).then((r) => { setLocal(before); return r.ok ? null : "Annulation impossible"; }) });
    }
    return "Une dépense déjà faite garde sa date";
  }, [c.data, key, patch, run, setFixedOverride]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Total du mois d'une catégorie (saisie sans date), comme dans « Totaux du mois ». null = plus rien de saisi. */
  const setTotal = useCallback(async (group: "revenus" | "fixes", category: string, total: number | null, label: string): Promise<string | null> => {
    const line = c.data?.lines.find((l) => l.group === group && l.category === category && !l.subCategory) ?? null; const before = line?.amount ?? null;
    const dated = (c.data?.days ?? []).filter((d) => d.group === group && d.category === category && !d.subCategory).reduce((a, d) => a + d.amount, 0);
    const setLocal = (v: number | null) => patch((d) => { const rest = d.lines.filter((l) => !(l.group === group && l.category === category && !l.subCategory));
      return { ...d, lines: v == null ? rest : [...rest, { ...(line ?? { group, category, subCategory: "" }), amount: v, undated: Math.round((v - dated) * 100) / 100 }] }; });
    const send = (v: number | null) => sendJson("/api/entries", "POST", { year, month, lines: [{ group, category, subCategory: null, amount: v }] });
    return run({ apply: () => setLocal(total), rollback: () => setLocal(before), call: () => send(total), label, undo: () => send(before).then((r) => { if (r.ok) setLocal(before); return r.ok ? null : "Annulation impossible"; }) });
  }, [c.data, patch, run, year, month]);
  const totalOf = (it: Item) => c.data?.lines.find((l) => l.group === it.group && l.category === it.category && !l.subCategory)?.amount ?? null;
  /** Habituel, mais pas ce mois-ci : saisi à 0 (l'estimation disparaît, le mois reste complet). */
  const skipUsual = useCallback((it: Item) => setTotal(it.group as "revenus" | "fixes", it.category, 0, `${it.name} : pas ce mois-ci`), [setTotal]);
  /** Charge fixe comptée deux fois : le paiement daté reste, le montant sans date en double est retiré. */
  const fixDouble = useCallback((it: Item) => { const t = totalOf(it); return t == null || it.double == null ? Promise.resolve("Rien à corriger") : setTotal("fixes", it.category, Math.round((t - it.double) * 100) / 100, `${it.name} : double retiré`); }, [setTotal, c.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const pay = useCallback(async (it: Item): Promise<string | null> => {
    if (it.status === "paid") return null;
    const date = it.date ?? (today.startsWith(key) ? today : `${key}-01`);
    if (it.kind === "category" && it.usual != null) return addEntry({ date, group: it.group as DayEntry["group"], category: it.category, amount: it.usual, note: null });
    if (it.kind === "fixed") {
      const tmp = tmpId(); const e = { date, group: "fixes" as const, category: it.category, amount: it.amount, fixedCostId: it.ref.fixedCostId!, note: null };
      let saved: any = null;
      return run({ apply: () => patch((d) => ({ ...d, days: [...d.days, { ...e, id: tmp, year, month, pending: true } as any] })),
        rollback: () => patch((d) => ({ ...d, days: d.days.filter((x) => x.id !== tmp) })),
        call: () => sendJson("/api/days", "POST", e),
        after: async (r) => { saved = await r.json(); patch((d) => ({ ...d, days: d.days.map((x) => (x.id === tmp ? saved : x)), lines: addToLine(d.lines, e, e.amount) })); },
        label: `${it.name} payé`, undo: async () => { if (!saved) return null; const r = await sendJson(`/api/days/${saved.id}`, "DELETE").catch(() => null); patch((d) => ({ ...d, days: d.days.filter((x) => x.id !== saved.id), lines: addToLine(d.lines, e, -e.amount) })); return r?.ok ? null : "Annulation impossible"; } });
    }
    if (it.kind === "planned") {
      const p = plannedOf(it); if (!p) return null; const tmp = tmpId();
      const e = { date, group: p.group as any, category: p.category, amount: p.amount };
      return run({ apply: () => patch((d) => ({ ...d, days: [...d.days, { ...e, id: tmp, year, month, pending: true } as any], planned: (d.planned ?? []).map((x) => (x.id === p.id ? { ...x, paidEntryId: tmp } : x)) })),
        rollback: () => patch((d) => ({ ...d, days: d.days.filter((x) => x.id !== tmp), planned: (d.planned ?? []).map((x) => (x.id === p.id ? { ...x, paidEntryId: null } : x)) })),
        call: () => sendJson(`/api/planned/${p.id}/pay`, "POST"),
        after: async (r) => { const { item, entry } = await r.json(); patch((d) => ({ ...d, days: d.days.map((x) => (x.id === tmp ? entry : x)), planned: (d.planned ?? []).map((x) => (x.id === p.id ? item : x)), lines: addToLine(d.lines, e, e.amount) })); },
        label: `${it.name} payé`, undo: () => unpayPlanned(p.id, e) });
    }
    return null;
  }, [c.data, key, patch, run, today, year, month]); // eslint-disable-line react-hooks/exhaustive-deps

  const unpayPlanned = useCallback(async (id: string, e: { group: string; category: string; amount: number }) => {
    const r = await sendJson(`/api/planned/${id}/pay`, "DELETE").catch(() => null);
    patch((d) => { const p = (d.planned ?? []).find((x) => x.id === id); return { ...d, days: d.days.filter((x) => x.id !== p?.paidEntryId), lines: addToLine(d.lines, e, -e.amount), planned: (d.planned ?? []).map((x) => (x.id === id ? { ...x, paidEntryId: null } : x)) }; });
    return r?.ok ? null : "Annulation impossible";
  }, [patch]);

  const unpay = useCallback(async (it: Item): Promise<string | null> => {
    if (it.status !== "paid") return null;
    // Payée par le total du mois (sans date) : ce montant est retiré du total
    if (it.kind === "fixed" && !it.ref.entryId) { const t = totalOf(it); if (t == null) return "Montant modifiable dans Totaux du mois"; const left = Math.round((t - (it.paidAmount ?? 0)) * 100) / 100; return setTotal("fixes", it.category, left > 0 ? left : null, `${it.name} : paiement annulé`); }
    if (it.kind === "fixed" && it.ref.entryId) {
      const e = c.data?.days.find((d) => d.id === it.ref.entryId); if (!e) return null;
      return run({ apply: () => patch((d) => ({ ...d, days: d.days.filter((x) => x.id !== e.id), lines: addToLine(d.lines, e, -e.amount) })),
        rollback: () => patch((d) => ({ ...d, days: [...d.days, e as any], lines: addToLine(d.lines, e, e.amount) })), call: () => sendJson(`/api/days/${e.id}`, "DELETE"),
        label: `${it.name} : paiement annulé`, undo: () => pay({ ...it, status: "planned" }) });
    }
    if (it.kind === "planned") { const p = plannedOf(it); if (!p) return null; const err = await unpayPlanned(p.id, { group: p.group, category: p.category, amount: it.paidAmount ?? p.amount }); if (!err) { const u: Undo = { label: "", run: () => pay({ ...it, status: "planned" }), of: accountKey() }; undoStack.push(u); notify(`${it.name} : paiement annulé`, "success", { label: "Annuler", onClick: () => u.run() }); } return err; }
    return null;
  }, [c.data, patch, run, pay, unpayPlanned, notify]); // eslint-disable-line react-hooks/exhaustive-deps

  const setAmount = useCallback(async (it: Item, amount: number): Promise<string | null> => {
    if (!(amount > 0)) return "Montant positif requis";
    if (it.kind === "category" && it.usual != null) return addEntry({ date: today.startsWith(key) ? today : `${key}-01`, group: it.group as DayEntry["group"], category: it.category, amount, note: null });
    if (it.kind === "fixed") {
      if (it.status === "paid" && !it.ref.entryId) { const t = totalOf(it); return t == null ? "Montant modifiable dans Totaux du mois" : setTotal("fixes", it.category, Math.round((t - (it.paidAmount ?? 0) + amount) * 100) / 100, `${it.name} : montant modifié`); }
      if (it.status === "paid" && it.ref.entryId) return setEntryAmount(it.ref.entryId, amount, it.name);
      const f = fixedOf(it); if (!f) return null; const cur = (f.overrides as any)?.[key] ?? {};
      return setFixedOverride(f.id, { ...cur, amount }, `${it.name} : montant de ce mois modifié`);
    }
    if (it.kind === "planned") {
      const p = plannedOf(it); if (!p) return null; const before = p.amount;
      const setLocal = (a: number) => patch((d) => ({ ...d, planned: (d.planned ?? []).map((x) => (x.id === p.id ? { ...x, amount: a } : x)),
        ...(p.paidEntryId ? { days: d.days.map((x) => (x.id === p.paidEntryId ? { ...x, amount: a } : x)), lines: addToLine(d.lines, p, a - (d.planned ?? []).find((x) => x.id === p.id)!.amount) } : {}) }));
      return run({ apply: () => setLocal(amount), rollback: () => setLocal(before), call: () => sendJson(`/api/planned/${p.id}`, "PATCH", { amount }),
        label: `${it.name} : montant modifié`, undo: () => sendJson(`/api/planned/${p.id}`, "PATCH", { amount: before }).then((r) => { setLocal(before); return r.ok ? null : "Annulation impossible"; }) });
    }
    if (it.kind === "entry" && it.ref.entryId) return setEntryAmount(it.ref.entryId, amount, it.name);
    return "Montant modifiable dans Objectifs";
  }, [c.data, key, patch, run, setFixedOverride]); // eslint-disable-line react-hooks/exhaustive-deps

  const setEntryAmount = useCallback(async (id: string, amount: number, name: string): Promise<string | null> => {
    const e = c.data?.days.find((d) => d.id === id); if (!e) return null; const before = e.amount;
    const setLocal = (a: number) => patch((d) => { const cur = d.days.find((x) => x.id === id); return { ...d, days: d.days.map((x) => (x.id === id ? { ...x, amount: a } : x)), lines: cur ? addToLine(d.lines, e, a - cur.amount) : d.lines }; });
    return run({ apply: () => setLocal(amount), rollback: () => setLocal(before), call: () => sendJson(`/api/days/${id}`, "PATCH", { amount }),
      label: `${name} : montant modifié`, undo: () => sendJson(`/api/days/${id}`, "PATCH", { amount: before }).then((r) => { setLocal(before); return r.ok ? null : "Annulation impossible"; }) });
  }, [c.data, patch, run]);

  /** Nouvelle dépense prévue (datée ou à planifier). */
  const createPlanned = useCallback(async (p: Omit<PlannedRow, "id" | "year" | "month">): Promise<string | null> => {
    const tmp = tmpId(); let saved: PlannedRow | null = null;
    return run({ apply: () => patch((d) => ({ ...d, planned: [...(d.planned ?? []), { ...p, id: tmp, year, month, pending: true }] })), rollback: () => patch((d) => ({ ...d, planned: (d.planned ?? []).filter((x) => x.id !== tmp) })),
      call: () => sendJson("/api/planned", "POST", { ...p, year, month }),
      after: async (r) => { saved = await r.json(); patch((d) => ({ ...d, planned: (d.planned ?? []).map((x) => (x.id === tmp ? saved! : x)) })); },
      label: `${p.name} prévu`, undo: async () => { if (!saved) return null; const r = await sendJson(`/api/planned/${saved.id}`, "DELETE").catch(() => null); patch((d) => ({ ...d, planned: (d.planned ?? []).filter((x) => x.id !== saved!.id) })); return r?.ok ? null : "Annulation impossible"; } });
  }, [patch, run, year, month]);

  /** Dépense ou rentrée faite (saisie complète ou rapide) — optimiste, annulable. */
  const addEntry = useCallback(async (e: Omit<DayEntry, "id"> & { projectLineId?: string | null }): Promise<string | null> => {
    const [y, m] = e.date.split("-").map(Number);
    let saved: any = null; const tmp = tmpId();
    return run({ apply: () => put(y, m, (d) => ({ ...d, days: [...d.days, { ...e, id: tmp, year: y, month: m, pending: true } as any] })), rollback: () => put(y, m, (d) => ({ ...d, days: d.days.filter((x) => x.id !== tmp) })),
      call: () => sendJson("/api/days", "POST", e),
      after: async (r) => { saved = await r.json(); put(y, m, (d) => ({ ...d, days: d.days.map((x) => (x.id === tmp ? saved : x)), lines: addToLine(d.lines, e, e.amount) })); },
      label: `${e.category} ajouté`, undo: async () => { if (!saved) return null; const r = await sendJson(`/api/days/${saved.id}`, "DELETE").catch(() => null); put(y, m, (d) => ({ ...d, days: d.days.filter((x) => x.id !== saved.id), lines: addToLine(d.lines, e, -e.amount) })); return r?.ok ? null : "Annulation impossible"; } });
  }, [run]);

  /** Ajout rapide sur un jour : jour passé ou aujourd'hui = dépense faite ; jour futur = dépense prévue. */
  const quickAdd = useCallback(async (q: { date: string; amount: number; category: string; group: "revenus" | "fixes" | "variables"; note?: string | null }): Promise<string | null> => {
    if (q.date > today) return createPlanned({ date: q.date, name: q.note || q.category, group: q.group, category: q.category, amount: q.amount });
    return addEntry({ date: q.date, group: q.group, category: q.category, amount: q.amount, note: q.note ?? null });
  }, [createPlanned, addEntry, today]);

  const removeItem = useCallback(async (it: Item): Promise<string | null> => {
    if (it.kind === "planned") {
      const p = plannedOf(it); if (!p) return null;
      return run({ apply: () => patch((d) => ({ ...d, planned: (d.planned ?? []).filter((x) => x.id !== p.id) })), rollback: () => patch((d) => ({ ...d, planned: [...(d.planned ?? []), p] })),
        call: () => sendJson(`/api/planned/${p.id}`, "DELETE"), label: `${it.name} supprimé`,
        undo: async () => { const { id: _i, paidEntryId: _p, pending: _x, ...rest } = p as any; const r = await sendJson("/api/planned", "POST", rest).catch(() => null); await resync(); return r?.ok ? null : "Annulation impossible"; } });
    }
    if (it.kind === "entry" && it.ref.entryId) {
      const e = c.data?.days.find((d) => d.id === it.ref.entryId); if (!e) return null;
      return run({ apply: () => patch((d) => ({ ...d, days: d.days.filter((x) => x.id !== e.id), lines: addToLine(d.lines, e, -e.amount) })), rollback: () => patch((d) => ({ ...d, days: [...d.days, e as any], lines: addToLine(d.lines, e, e.amount) })),
        call: () => sendJson(`/api/days/${e.id}`, "DELETE"), label: `${e.category} supprimé`,
        undo: async () => { const r = await sendJson("/api/days", "POST", { date: e.date, group: e.group, category: e.category, subCategory: e.subCategory ?? "", amount: e.amount, note: e.note ?? null, projectId: e.projectId ?? null, accountId: e.accountId ?? null }).catch(() => null); await resync(); return r?.ok ? null : "Annulation impossible"; } });
    }
    return "Ce poste se gère dans ses réglages";
  }, [c.data, patch, run, resync]); // eslint-disable-line react-hooks/exhaustive-deps

  const undo = useCallback(async () => {
    let i = undoStack.length - 1; while (i >= 0 && undoStack[i].of !== accountKey()) i--;
    if (i < 0) { notify("Rien à annuler", "info"); return; } const [u] = undoStack.splice(i, 1);
    const err = await u.run(); notify(err ?? "Action annulée", err ? "error" : "info");
  }, [notify]);

  // Ctrl/Cmd + Z (hors champ de saisie)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.key === "z" || e.key === "Z") || !(e.ctrlKey || e.metaKey) || e.shiftKey) return;
      const t = e.target as HTMLElement | null; if (t && (t.closest("input, textarea, select, [contenteditable=true]"))) return;
      e.preventDefault(); undo();
    };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, [undo]);

  // Rien n'est montré avant l'épargne prévue (plan, objectifs) : sans elle, le reste à dépenser serait trop haut, puis corrigé sous les yeux
  const known = plan.ready && ctx.ready;
  return { ...c, ctx, plan, cal: known ? c.cal : null, model: known ? model : null, today, schedule, unschedule, pay, unpay, skipUsual, fixDouble, setAmount, quickAdd, addEntry, createPlanned, removeItem, undo };
}
export type Planner = ReturnType<typeof usePlanner>;
