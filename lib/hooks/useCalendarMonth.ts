"use client";
// Données d'un mois du calendrier : chargées par mois, gardées en cache (clé = mois + version des données),
// mois précédent et suivant préchargés. Ajouts / suppressions optimistes : l'écran change tout de suite,
// l'enregistrement part en arrière-plan ; en cas d'échec, retour à l'état précédent.
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { errorOf, getDataVersion, getJson, sendJson } from "@/lib/api";
import type { FixedCost } from "@/lib/calendar/fixedCosts";
import { computeCalendarMonth, type DayEntry, type MonthLine } from "@/lib/calendar/month";
import type { UsualLine } from "@/lib/calendar/usual";
import { lensOf, previewVersion, spaceId } from "@/lib/couple/client";
import type { Contribution, PlannedRow } from "@/lib/planner/model";

export type MonthData = { days: (DayEntry & { year: number; month: number })[]; lines: (MonthLine & { projectId?: string | null })[]; fixedCosts: FixedCost[];
  flow: { expectedIncome: number | null; savingsGoal: number | null; startConfirmedAt: string | null; reflection: any; distributedAt?: string | null } | null;
  balance: { endBalance: number | null; startBalance: number | null; accountBalances: Record<string, number> | null; confirmedAt: string | null } | null;
  planned?: PlannedRow[]; contributions?: Contribution[]; usual?: UsualLine[] };

const cache = new Map<string, { v: number; data: MonthData }>();
const inflight = new Map<string, { v: number; p: Promise<MonthData> }>();
/** Par compte affiché : les chiffres de l'un (ou de l'aperçu à deux) ne s'affichent jamais dans le compte de l'autre, même le temps d'une lecture. */
const key = (y: number, m: number) => `${spaceId() ?? ""}|${lensOf() ?? ""}|${previewVersion() ?? ""}|${y}-${m}`;
const shift = (y: number, m: number, d: number) => { const i = y * 12 + (m - 1) + d; return [Math.floor(i / 12), (i % 12) + 1] as const; };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

// Version capturée AVANT la lecture et estampillée sur le résultat : une écriture survenue pendant la lecture
// rend celle-ci périmée. Lecture forcée ou version changée : la lecture en cours (état d'avant) n'est pas réutilisée.
export function fetchMonth(y: number, m: number, force = false): Promise<MonthData> {
  const k = key(y, m); const c = cache.get(k); const v = getDataVersion();
  if (!force && c && c.v === v) return Promise.resolve(c.data);
  const f = inflight.get(k);
  if (!force && f && f.v === v) return f.p;
  const done = () => { if (inflight.get(k)?.p === p) inflight.delete(k); };
  const p: Promise<MonthData> = getJson<MonthData>(`/api/days?annee=${y}&mois=${m}`)
    .then((d) => { if ((cache.get(k)?.v ?? -1) <= v) cache.set(k, { v, data: d }); done(); return d; })
    .catch((e) => { done(); throw e; });
  inflight.set(k, { v, p }); return p;
}
/** Remplace le mois en cache sans attendre le serveur (mise à jour optimiste) ; la version suit les écritures. */
export function put(y: number, m: number, f: (d: MonthData) => MonthData) {
  const k = key(y, m); const c = cache.get(k); if (!c) return;
  cache.set(k, { v: getDataVersion(), data: f(c.data) }); emit();
}
export const addToLine = (lines: MonthData["lines"], e: { group: string; category: string; subCategory?: string }, delta: number) => {
  const i = lines.findIndex((l) => l.group === e.group && l.category === e.category && (l.subCategory ?? "") === (e.subCategory ?? ""));
  if (i < 0) return delta > 0 ? [...lines, { group: e.group, category: e.category, subCategory: e.subCategory ?? "", amount: delta, undated: 0 }] : lines;
  const l = lines[i]; const undated = l.undated ?? l.amount;
  return lines.map((x, k) => (k === i ? { ...x, amount: Math.round((x.amount + delta) * 100) / 100, undated } : x));
};

export type NewEntry = Omit<DayEntry, "id"> & { projectLineId?: string | null };

export function useCalendarMonth(year: number, month: number, opts: { plannedSavings: number | null; planSavings?: number | null }) {
  const [data, setData] = useState<MonthData | null>(cache.get(key(year, month))?.data ?? null);
  const [error, setError] = useState<string | null>(null);
  const ym = useRef({ year, month }); ym.current = { year, month };
  const sync = useCallback(() => { const c = cache.get(key(ym.current.year, ym.current.month)); if (c) startTransition(() => setData(c.data)); }, []);
  useEffect(() => { listeners.add(sync); return () => { listeners.delete(sync); }; }, [sync]);
  const reload = useCallback((force = true) => fetchMonth(year, month, force).then((d) => { setData(d); setError(null); }).catch((e) => setError((e as Error).message)), [year, month]);
  useEffect(() => {
    let live = true; const c = cache.get(key(year, month)); setData(c?.data ?? null);
    fetchMonth(year, month).then((d) => { if (live) { setData(d); setError(null); } }).catch((e) => live && setError((e as Error).message));
    // préchargement des mois voisins, quand le navigateur est libre
    const idle = (window as any).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 300));
    idle(() => { for (const d of [-1, 1]) { const [y, m] = shift(year, month, d); fetchMonth(y, m).catch(() => {}); } });
    return () => { live = false; };
  }, [year, month]);

  const cal = useMemo(() => (data ? computeCalendarMonth({ year, month, dayEntries: data.days as DayEntry[], monthLines: data.lines, fixedCosts: data.fixedCosts, flow: data.flow, plannedSavings: opts.plannedSavings, planSavings: opts.planSavings ?? null, plannedItems: data.planned ?? [], usual: data.usual ?? [] }) : null),
    [data, year, month, opts.plannedSavings, opts.planSavings]);

  /** Ajout optimiste : visible tout de suite, enregistré ensuite. Renvoie l'erreur éventuelle. */
  const add = useCallback(async (e: NewEntry): Promise<string | null> => {
    const [y, m] = e.date.split("-").map(Number); const tmp = `tmp-${Math.random().toString(36).slice(2)}`;
    put(y, m, (d) => ({ ...d, days: [...d.days, { ...e, id: tmp, year: y, month: m, pending: true } as any] }));
    const r = await sendJson("/api/days", "POST", e).catch(() => null);
    if (!r?.ok) { const msg = await errorOf(r, "Enregistrement impossible"); put(y, m, (d) => ({ ...d, days: d.days.filter((x) => x.id !== tmp) })); return msg; }
    const saved = await r.json();
    put(y, m, (d) => ({ ...d, days: d.days.map((x) => (x.id === tmp ? saved : x)), lines: addToLine(d.lines, e, e.amount) }));
    return null;
  }, []);

  const remove = useCallback(async (entry: DayEntry & { year?: number; month?: number }): Promise<string | null> => {
    const [y, m] = entry.date.split("-").map(Number);
    put(y, m, (d) => ({ ...d, days: d.days.filter((x) => x.id !== entry.id), lines: addToLine(d.lines, entry, -entry.amount) }));
    const r = await sendJson(`/api/days/${entry.id}`, "DELETE").catch(() => null);
    if (!r?.ok) { put(y, m, (d) => ({ ...d, days: [...d.days, entry as any], lines: addToLine(d.lines, entry, entry.amount) })); return await errorOf(r, "Suppression impossible"); }
    return null;
  }, []);

  const update = useCallback(async (entry: DayEntry, patch: Partial<DayEntry> & { projectLineId?: string | null }): Promise<string | null> => {
    const r = await sendJson(`/api/days/${entry.id}`, "PATCH", patch).catch(() => null);
    if (!r?.ok) return await errorOf(r, "Modification impossible");
    const [y, m] = entry.date.split("-").map(Number); await fetchMonth(y, m, true);
    if (patch.date) { const [y2, m2] = patch.date.split("-").map(Number); if (y2 !== y || m2 !== m) await fetchMonth(y2, m2, true); }
    emit(); return null;
  }, []);

  const setFlow = useCallback(async (patch: Record<string, unknown>) => {
    const r = await sendJson("/api/flow", "PUT", { year, month, ...patch }).catch(() => null);
    if (!r?.ok) return await errorOf(r, "Enregistrement impossible");
    const f = await r.json(); put(year, month, (d) => ({ ...d, flow: f })); return null;
  }, [year, month]);

  return { data, cal, error, loading: !data && !error, add, remove, update, setFlow, reload };
}
