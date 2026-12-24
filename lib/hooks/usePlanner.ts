"use client";
// Planificateur : postes du mois + actions (planifier, déplacer, ramener dans la liste, payer, montant, ajout rapide).
// Chaque action est optimiste (l'écran change tout de suite) et annulable (pile d'annulation : toast + Ctrl/Cmd+Z).
// En cas d'échec, l'état précédent revient et l'erreur est affichée.
import { useCallback, useEffect, useMemo, useRef } from "react";
import { errorOf, sendJson } from "@/lib/api";
import { ym } from "@/lib/calendar/fixedCosts";
import type { DayEntry } from "@/lib/calendar/month";
import { useCalendarContext, type CtxGoal } from "@/lib/hooks/useCalendarContext";
import { addToLine, fetchMonth, put, useCalendarMonth, type MonthData } from "@/lib/hooks/useCalendarMonth";
import { buildPlanner, type Item, type PlannedRow } from "@/lib/planner/model";

export type Scope = "month" | "future";
type Undo = { label: string; run: () => Promise<string | null> };
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const tmpId = () => `tmp-${Math.random().toString(36).slice(2)}`;

// Pile d'annulation commune (Saisie et Plan > Ce mois partagent le même composant)
const undoStack: Undo[] = [];

export function usePlanner(year: number, month: number, notify: (text: string, tone?: "success" | "error" | "info", action?: { label: string; onClick: () => void }) => void) {
  const ctx = useCalendarContext();
  const c = useCalendarMonth(year, month, { plannedSavings: ctx.plannedSavings });
  const today = iso(new Date());
  const model = useMemo(() => (c.cal && c.data ? buildPlanner({ year, month, cal: c.cal, days: c.data.days as DayEntry[], lines: c.data.lines, planned: c.data.planned ?? [],
    contributions: c.data.contributions ?? [], goals: ctx.goals, categories: ctx.cats as any, today }) : null), [c.cal, c.data, ctx.goals, ctx.cats, year, month, today]);

  const patch = useCallback((f: (d: MonthData) => MonthData) => put(year, month, f), [year, month]);
  const resync = useCallback(() => fetchMonth(year, month, true).then(() => put(year, month, (d) => d)).catch(() => {}), [year, month]);
  const setGoal = useCallback((id: string, f: (g: CtxGoal) => CtxGoal) => ctx.setGoals((gs) => gs && gs.map((g) => (g.id === id ? f(g) : g))), [ctx]);

  /** Exécute une écriture : `apply` (optimiste) puis `call` ; `rollback` si échec. Enregistre l'annulation. */
  const run = useCallback(async (o: { apply?: () => void; rollback?: () => void; call: () => Promise<Response | null>; label?: string; undo?: Undo["run"]; after?: (r: Response) => Promise<void> | void }) => {
    o.apply?.();
    const r = await o.call().catch(() => null);
    if (!r?.ok) { o.rollback?.(); const m = await errorOf(r, "Enregistrement impossible"); notify(m, "error"); resync(); return m; }
    await o.after?.(r);
    if (o.label && o.undo) {
      const u: Undo = { label: o.label, run: o.undo };
      undoStack.push(u); if (undoStack.length > 50) undoStack.shift();
      notify(o.label, "success", { label: "Annuler", onClick: () => { const i = undoStack.lastIndexOf(u); if (i >= 0) undoStack.splice(i, 1); u.run(); } });
    }
    return null;
  }, [notify, resync]);

  const fixedOf = (it: Item) => c.data?.fixedCosts.find((f) => f.id === it.ref.fixedCostId) ?? null;
  const goalOf = (it: Item) => ctx.goals.find((g) => g.id === it.ref.goalId) ?? null;
  const plannedOf = (it: Item) => c.data?.planned?.find((p) => p.id === it.ref.plannedId) ?? null;
  const key = ym(year, month);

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
    if (it.kind === "goal") {
      const g = goalOf(it); if (!g) return null;
      const before = { contributionDay: g.contributionDay ?? null, contributionOverrides: g.contributionOverrides ?? null };
      const ov = { ...(g.contributionOverrides ?? {}) };
      const next = scope === "future" ? { contributionDay: day, contributionOverrides: (() => { const o = { ...ov }; delete o[key]; return Object.keys(o).length ? o : null; })() }
        : { contributionDay: g.contributionDay ?? null, contributionOverrides: { ...ov, [key]: { day } } };
      return run({ apply: () => setGoal(g.id, (x) => ({ ...x, ...next })), rollback: () => setGoal(g.id, (x) => ({ ...x, ...before })), call: () => sendJson(`/api/goals/${g.id}`, "PATCH", next),
        label: scope === "future" ? `${it.name} : le ${day}, chaque mois` : `${it.name} : le ${day}`,
        undo: () => sendJson(`/api/goals/${g.id}`, "PATCH", before).then((r) => { setGoal(g.id, (x) => ({ ...x, ...before })); return r.ok ? null : "Annulation impossible"; }) });
    }
    if (it.kind === "entry") {
      const e = c.data?.days.find((d) => d.id === it.ref.entryId); if (!e) return null; const before = e.date;
      const setLocal = (dt: string) => patch((d) => ({ ...d, days: d.days.map((x) => (x.id === e.id ? { ...x, date: dt } : x)) }));
      return run({ apply: () => setLocal(date), rollback: () => setLocal(before), call: () => sendJson(`/api/days/${e.id}`, "PATCH", { date }),
        label: `${e.category} déplacé au ${day}`, undo: () => sendJson(`/api/days/${e.id}`, "PATCH", { date: before }).then((r) => { setLocal(before); return r.ok ? null : "Annulation impossible"; }) });
    }
    return null;
  }, [c.data, ctx.goals, key, patch, run, setFixedOverride, setGoal, resync, year, month]); // eslint-disable-line react-hooks/exhaustive-deps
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
    if (it.kind === "goal") {
      const g = goalOf(it); if (!g) return null;
      const before = { contributionOverrides: g.contributionOverrides ?? null };
      const next = { contributionOverrides: { ...(g.contributionOverrides ?? {}), [key]: { unscheduled: true } } };
      return run({ apply: () => setGoal(g.id, (x) => ({ ...x, ...next })), rollback: () => setGoal(g.id, (x) => ({ ...x, ...before })), call: () => sendJson(`/api/goals/${g.id}`, "PATCH", next),
        label: `${it.name} : à planifier`, undo: () => sendJson(`/api/goals/${g.id}`, "PATCH", before).then((r) => { setGoal(g.id, (x) => ({ ...x, ...before })); return r.ok ? null : "Annulation impossible"; }) });
    }
    return "Une dépense déjà faite garde sa date";
  }, [c.data, ctx.goals, key, patch, run, setFixedOverride, setGoal]); // eslint-disable-line react-hooks/exhaustive-deps

  const pay = useCallback(async (it: Item): Promise<string | null> => {
    if (it.status === "paid") return null;
    const date = it.date ?? (today.startsWith(key) ? today : `${key}-01`);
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
    if (it.kind === "goal") {
      const g = goalOf(it); if (!g) return null; const tmp = tmpId(); let saved: any = null;
      const row = { id: tmp, goalId: g.id, year, month, amount: it.amount, source: "plan" };
      return run({ apply: () => patch((d) => ({ ...d, contributions: [...(d.contributions ?? []), row] })), rollback: () => patch((d) => ({ ...d, contributions: (d.contributions ?? []).filter((x) => x.id !== tmp) })),
        call: () => sendJson(`/api/goals/${g.id}/contributions`, "POST", { year, month, amount: it.amount, source: "plan" }),
        after: async (r) => { saved = await r.json(); patch((d) => ({ ...d, contributions: (d.contributions ?? []).map((x) => (x.id === tmp ? saved : x)) })); },
        label: `${g.name} : ${"versement fait"}`, undo: async () => { if (!saved) return null; const r = await sendJson(`/api/goals/${g.id}/contributions?cid=${saved.id}`, "DELETE").catch(() => null); patch((d) => ({ ...d, contributions: (d.contributions ?? []).filter((x) => x.id !== saved.id) })); return r?.ok ? null : "Annulation impossible"; } });
    }
    return null;
  }, [c.data, ctx.goals, key, patch, run, today, year, month]); // eslint-disable-line react-hooks/exhaustive-deps

  const unpayPlanned = useCallback(async (id: string, e: { group: string; category: string; amount: number }) => {
    const r = await sendJson(`/api/planned/${id}/pay`, "DELETE").catch(() => null);
    patch((d) => { const p = (d.planned ?? []).find((x) => x.id === id); return { ...d, days: d.days.filter((x) => x.id !== p?.paidEntryId), lines: addToLine(d.lines, e, -e.amount), planned: (d.planned ?? []).map((x) => (x.id === id ? { ...x, paidEntryId: null } : x)) }; });
    return r?.ok ? null : "Annulation impossible";
  }, [patch]);

  const unpay = useCallback(async (it: Item): Promise<string | null> => {
    if (it.status !== "paid") return null;
    if (it.kind === "fixed" && it.ref.entryId) {
      const e = c.data?.days.find((d) => d.id === it.ref.entryId); if (!e) return null;
      return run({ apply: () => patch((d) => ({ ...d, days: d.days.filter((x) => x.id !== e.id), lines: addToLine(d.lines, e, -e.amount) })),
        rollback: () => patch((d) => ({ ...d, days: [...d.days, e as any], lines: addToLine(d.lines, e, e.amount) })), call: () => sendJson(`/api/days/${e.id}`, "DELETE"),
        label: `${it.name} : paiement annulé`, undo: () => pay({ ...it, status: "planned" }) });
    }
    if (it.kind === "planned") { const p = plannedOf(it); if (!p) return null; const err = await unpayPlanned(p.id, { group: p.group, category: p.category, amount: it.paidAmount ?? p.amount }); if (!err) { const u: Undo = { label: "", run: () => pay({ ...it, status: "planned" }) }; undoStack.push(u); notify(`${it.name} : paiement annulé`, "success", { label: "Annuler", onClick: () => u.run() }); } return err; }
    if (it.kind === "goal") {
      const g = goalOf(it); const ids = it.ref.contributionIds ?? []; if (!g || !ids.length) return null;
      const removed = (c.data?.contributions ?? []).filter((x) => ids.includes(x.id));
      return run({ apply: () => patch((d) => ({ ...d, contributions: (d.contributions ?? []).filter((x) => !ids.includes(x.id)) })), rollback: () => patch((d) => ({ ...d, contributions: [...(d.contributions ?? []), ...removed] })),
        call: async () => { let last: Response | null = null; for (const id of ids) { last = await sendJson(`/api/goals/${g.id}/contributions?cid=${id}`, "DELETE"); if (!last.ok) return last; } return last; },
        label: `${g.name} : versement annulé`, undo: () => pay({ ...it, status: "planned" }) });
    }
    return null;
  }, [c.data, ctx.goals, patch, run, pay, unpayPlanned, notify]); // eslint-disable-line react-hooks/exhaustive-deps

  const setAmount = useCallback(async (it: Item, amount: number): Promise<string | null> => {
    if (!(amount > 0)) return "Montant positif requis";
    if (it.kind === "fixed") {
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
    const u = undoStack.pop(); if (!u) { notify("Rien à annuler", "info"); return; }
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

  return { ...c, ctx, model, today, schedule, unschedule, pay, unpay, setAmount, quickAdd, addEntry, createPlanned, removeItem, undo };
}
export type Planner = ReturnType<typeof usePlanner>;
