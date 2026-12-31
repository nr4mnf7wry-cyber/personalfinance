// Compte à deux : réunir deux comptes, ou en ressortir (pur, testé : tests/couple.test.ts).
//  • Rien n'est modifié dans les comptes d'origine : la fusion écrit une COPIE dans un espace commun, avec le propriétaire
//    de chaque bien, prêt, compte, placement et revenu.
//  • Les charges de même nom deviennent une seule ligne (montants additionnés, sauf si les deux disent que c'est la même
//    charge, saisie des deux côtés), aussi quand elle est fixe chez l'un et variable chez l'autre. Les revenus restent séparés par personne.
//  • Un bien, un prêt, un compte ou un objectif déclaré par les deux n'est compté qu'une fois, seulement s'ils l'ont confirmé.
//  • Chaque ligne garde à qui elle était avant (pastOwnerId, pastShare, past) : avant le premier mois commun, chacun retrouve
//    ses propres dépenses, biens, prêts et comptes (lib/couple/viewRows).
//  • Solde de fin de mois commun connu seulement si les deux soldes le sont (jamais 0 à la place d'un solde manquant).
import { usualLines } from "@/lib/calendar/usual";
import { shortRevenue, withName, type Member, type Owner } from "@/lib/couple/names";
import { ymKey } from "@/lib/couple/period";
import { datedBefore, viewRow, type ViewContext } from "@/lib/couple/viewRows";
import { localToday } from "@/lib/dates";

export type Row = Record<string, any>;
export type Dataset = {
  categories: Row[]; balances: Row[]; entries: Row[]; days: Row[]; planned: Row[]; fixedCosts: Row[];
  instruments: Row[]; prices: Row[]; transactions: Row[]; dividends: Row[]; assets: Row[]; debts: Row[]; accounts: Row[]; goals: Row[];
  monthFlows: Row[]; versions: Row[]; drivers: Row[]; events: Row[]; scenarios: Row[]; planSettings: Row | null; preferences: Row | null;
  /** copie d'un compte : titre écrit → titres d'origine, dont il reprend les cours */ titles?: Record<string, string[]>;
};
export type PairKind = "asset" | "loan" | "account" | "goal" | "cost";
/** `a` et `b` : identifiants (ou nom de charge pour « cost ») chez l'un et chez l'autre. */
export type Pair = { kind: PairKind; a: string; b: string; same: boolean };
export type Choices = { pairs: Pair[]; owners: Record<string, Owner> };
export const LEGACY = "legacy:";

export const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/\s+/g, " ");
const r2 = (n: number) => Math.round(n * 100) / 100;
const ymOf = (r: Row) => r.year * 12 + r.month;
const addKnown = (a: number | null | undefined, b: number | null | undefined) => (a == null ? b ?? null : b == null ? a : r2(a + b));
const dayOf = (d: unknown) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);

// ---------- Même intitulé, groupe différent ----------
/** Une dépense de même nom, fixe chez l'un et variable chez l'autre, devient une charge fixe chez les deux : une seule ligne,
 *  montants réunis (même règle que le plan, lib/fplan/adapters.mergeSameName). Qui a le nom dans les deux groupes l'a voulu :
 *  rien ne change. */
export function sameGroup(A: Dataset, B: Dataset): [Dataset, Dataset] {
  const names = (d: Dataset, g: string) => new Set([...d.categories.filter((c) => c.group === g).map((c) => norm(c.name)), ...d.entries.filter((e) => e.group === g).map((e) => norm(e.category))]);
  const [fa, va, fb, vb] = [names(A, "fixes"), names(A, "variables"), names(B, "fixes"), names(B, "variables")];
  const moving = (vars: Set<string>, own: Set<string>, fix: Set<string>, others: Set<string>) => new Set(Array.from(vars).filter((n) => !own.has(n) && fix.has(n) && !others.has(n)));
  const regroup = (d: Dataset, to: Set<string>): Dataset => {
    if (!to.size) return d;
    const row = (name: string) => (r: Row): Row => (r.group === "variables" && to.has(norm(r[name])) ? { ...r, group: "fixes" } : r);
    const key = (k: any) => (typeof k === "string" && k.startsWith("var:cat:") && to.has(norm(k.slice(8))) ? `fix:cat:${k.slice(8)}` : k);
    return { ...d, categories: d.categories.map(row("name")), entries: d.entries.map(row("category")), days: d.days.map(row("category")), planned: d.planned.map(row("category")),
      versions: d.versions.map((v) => ({ ...v, lines: (v.lines ?? []).map((l: Row) => (key(l.key) === l.key ? l : { ...l, key: key(l.key), group: "fixes", parentKey: null, pillar: null })) })),
      drivers: d.drivers.map((x) => ({ ...x, target: key(x.target) })), events: d.events.map((e) => ({ ...e, effects: (e.effects ?? []).map((f: Row) => ({ ...f, ...(f.line ? { line: key(f.line) } : {}) })) })) };
  };
  return [regroup(A, moving(va, fa, fb, vb)), regroup(B, moving(vb, fb, fa, va))];
}

// ---------- Suggestions de doublons (jamais appliquées sans confirmation) ----------
const near = (a: number, b: number) => Math.abs(a - b) <= 0.1 * Math.max(Math.abs(a), Math.abs(b), 1);
export function suggestPairs(left: Dataset, right: Dataset): { kind: PairKind; a: string; b: string }[] {
  const [A, B] = sameGroup(left, right);
  const out: { kind: PairKind; a: string; b: string }[] = [];
  const match = (kind: PairKind, as: Row[], bs: Row[], ok: (x: Row, y: Row) => boolean) => {
    const used = new Set<string>();
    for (const x of as) { const y = bs.find((r) => !used.has(r.id) && ok(x, r)); if (y) { used.add(y.id); out.push({ kind, a: x.id, b: y.id }); } }
  };
  const live = (x: Row) => !x.closedAt;
  match("asset", A.assets.filter(live), B.assets.filter(live), (x, y) => (x.kind ?? "other") === (y.kind ?? "other") && (norm(x.name) === norm(y.name) || (x.kind === "real_estate" && near(x.amountInvested, y.amountInvested))));
  match("loan", A.debts, B.debts, (x, y) => norm(x.name) === norm(y.name) || (x.type === y.type && near(x.amount, y.amount) && x.interestRatePct === y.interestRatePct));
  match("account", A.accounts, B.accounts, (x, y) => norm(x.name) === norm(y.name) || (/commun|joint/.test(norm(x.name)) && /commun|joint/.test(norm(y.name))));
  match("goal", A.goals.filter((g) => !g.archived), B.goals.filter((g) => !g.archived), (x, y) => x.type === y.type && norm(x.name) === norm(y.name));
  const fixes = (d: Dataset) => d.categories.filter((c) => c.group === "fixes" && !c.archived);
  for (const x of fixes(A)) { const y = fixes(B).find((c) => norm(c.name) === norm(x.name)); if (y) out.push({ kind: "cost", a: x.name, b: y.name }); }
  return out;
}

// ---------- Deux lignes réunies ----------
const chosen = (c: Row) => (c.overridden ? c.userValue : c.userValue ?? c.refValue) as number | null;
/** Case d'une ligne de plan : référence et montant écrit additionnés, inconnus si l'un des deux l'est. */
export const addCell = (x: Row, c: Row): Row => {
  const edited = x.overridden || c.overridden; const ref0 = x.refValue == null || c.refValue == null ? null : r2(x.refValue + c.refValue); const v0 = chosen(x), v1 = chosen(c);
  return { ...x, refValue: ref0, overridden: edited, userValue: edited ? (v0 == null || v1 == null ? null : r2(v0 + v1)) : null, baseRefAtOverride: edited ? ref0 : null, note: [x.note, c.note].filter(Boolean).join(" · ") || null,
    months: Array.isArray(x.months) && Array.isArray(c.months) ? x.months.map((m: number | null, k: number) => (m == null || c.months[k] == null ? null : r2(m + c.months[k]))) : null };
};
/** Réglages d'une catégorie qui en rejoint une autre ; `once` : la même charge, saisie des deux côtés. */
export const joinCategory = (x: Row, c: Row, once = false): Row => {
  const sum = (f: string) => (once ? x[f] ?? c[f] ?? null : addKnown(x[f], c[f]));
  return { defaultAmount: sum("defaultAmount"), monthlyBudget: sum("monthlyBudget"), softLimit: sum("softLimit"), archivedBudget: sum("archivedBudget"),
    softLimitOn: x.softLimitOn || c.softLimitOn, pillar: x.pillar ?? c.pillar ?? null, parentGroup: x.parentGroup ?? c.parentGroup ?? null, archived: x.archived && c.archived, isInvestment: x.isInvestment || c.isInvestment,
    expiresAt: x.expiresAt == null || c.expiresAt == null ? null : new Date(Math.max(+new Date(x.expiresAt), +new Date(c.expiresAt))) };
};

// ---------- Fusion ----------
export function mergeDatasets(left: Dataset, right: Dataset, choices: Choices, members: [Member, Member], newId: () => string, from: string | null = null): Dataset {
  const [A, B] = sameGroup(left, right);
  const sides = [{ d: A, m: members[0] }, { d: B, m: members[1] }] as const;
  const id = new Map<string, string>(); // ancien identifiant → nouveau
  const nid = (old: string) => { let n = id.get(old); if (!n) { n = newId(); id.set(old, n); } return n; };
  const ref = (old: string | null | undefined) => (old ? id.get(old) ?? null : null);
  const same = (k: PairKind) => choices.pairs.filter((p) => p.kind === k && p.same);
  const twin = new Set<string>(); // lignes de B déjà représentées par celle de A
  const twinOf = new Map<string, Row>(); // identifiant A → ligne de B
  const pairUp = (k: PairKind, bs: Row[]) => { for (const p of same(k)) { const y = bs.find((r) => r.id === p.b); if (!y) continue; id.set(p.b, nid(p.a)); twin.add(p.b); twinOf.set(p.a, y); } };
  pairUp("asset", B.assets); pairUp("loan", B.debts); pairUp("account", B.accounts); pairUp("goal", B.goals);
  const ownerOf = (r: Row, m: Member): Owner => (r.id in choices.owners ? choices.owners[r.id] : twinOf.has(r.id) ? null : m.id);
  /** À qui c'était avant, si la fusion en change ; une ligne déclarée par les deux était déjà commune. */
  const wasOf = (r: Row, m: Member): string | null => (twinOf.has(r.id) || ownerOf(r, m) === m.id ? null : m.id);
  const sameCost = new Set(same("cost").map((p) => norm(p.a)));

  // Catégories : revenus par personne, le reste réuni par nom
  const categories: Row[] = []; const catName = [new Map<string, string>(), new Map<string, string>()];
  const ck = (group: string, name: string) => `${group}|${name}`;
  const byNorm = new Map<string, Row>();
  const revNames = sides.map((s) => new Set(s.d.categories.filter((c) => c.group === "revenus").map((c) => norm(c.name)).concat(
    s.d.entries.filter((e) => e.group === "revenus").map((e) => norm(e.category)))));
  const mapCategory = (i: number, group: string, name: string): string => {
    const k = ck(group, name); const known = catName[i].get(k); if (known) return known;
    let out = name;
    if (group === "revenus") { if (revNames[1 - i].has(norm(name))) out = withName(name, sides[i].m.name); }
    else out = byNorm.get(ck(group, norm(name)))?.name ?? name;
    catName[i].set(k, out); return out;
  };
  sides.forEach((s, i) => {
    for (const c of s.d.categories) {
      if (c.group === "revenus") { categories.push({ ...c, id: nid(c.id), name: mapCategory(i, c.group, c.name), ownerId: s.m.id }); continue; }
      const k = ck(c.group, norm(c.name)); const x = byNorm.get(k);
      if (!x) { const n = { ...c, id: nid(c.id), ownerId: null, isAdjustment: c.isAdjustment && !categories.some((q) => q.isAdjustment) }; byNorm.set(k, n); categories.push(n); mapCategory(i, c.group, c.name); continue; }
      id.set(c.id, x.id);
      const once = c.group === "fixes" && sameCost.has(norm(c.name));
      Object.assign(x, joinCategory(x, c, once));
      mapCategory(i, c.group, c.name);
    }
  });
  // Revenus saisis dont la catégorie a été supprimée : recréée (archivée) pour garder leur propriétaire
  sides.forEach((s, i) => {
    for (const e of s.d.entries) if (e.group === "revenus" && !s.d.categories.some((c) => c.group === "revenus" && c.name === e.category)) {
      const name = mapCategory(i, "revenus", e.category);
      if (!categories.some((c) => c.group === "revenus" && c.name === name)) categories.push({ id: newId(), group: "revenus", name, order: 0, archived: true, ownerId: s.m.id });
    }
  });

  // Comptes
  const accounts: Row[] = []; const accNames = new Set<string>();
  const unique = (name: string, m: Member, taken: Set<string>) => { let n = name; if (taken.has(n)) n = withName(name, m.name); for (let k = 2; taken.has(n); k++) n = `${withName(name, m.name)} ${k}`; taken.add(n); return n; };
  // Personne sans compte ni solde (compte neuf) : son passé n'a pas de solde à attendre, le total des deux reste celui de l'autre
  const blank = sides.map((s) => !s.d.accounts.length && !s.d.balances.some((b) => b.endBalance != null || Object.values(b.accountBalances ?? {}).some((v) => typeof v === "number")));
  sides.forEach((s, i) => {
    for (const a of s.d.accounts) {
      if (twin.has(a.id)) continue;
      accounts.push({ ...a, id: nid(a.id), name: unique(a.name, s.m, accNames), ownerId: ownerOf(a, s.m), pastOwnerId: wasOf(a, s.m), order: accounts.length,
        categoryIds: (a.categoryIds ?? []).map((n: string) => { const x = ref(n); if (x) return x; const c = s.d.categories.find((q) => q.name === n); return c ? mapCategory(i, c.group, n) : n; }) });
    }
    if (!s.d.accounts.length) { const n = newId(); id.set(LEGACY + s.m.id, n); accounts.push({ id: n, name: unique(`Comptes de ${s.m.name}`, s.m, accNames), categoryIds: [], balance: 0, order: accounts.length, ownerId: s.m.id }); }
  });
  // Solde par compte d'un mois ; total saisi sans détail → « legacy:<membre> » (ou son unique compte créé ci-dessus)
  const detail = (i: number, b: Row | undefined): Record<string, number> | null => {
    if (!b) return null;
    const ab = Object.entries((b.accountBalances ?? {}) as Record<string, number>).filter(([, v]) => typeof v === "number");
    const total = ab.reduce((x, [, v]) => x + v, 0);
    if (ab.length && (b.endBalance == null || Math.abs(total - b.endBalance) < 0.01) && ab.every(([k]) => id.has(k))) return Object.fromEntries(ab.map(([k, v]) => [id.get(k)!, v]));
    return b.endBalance == null ? null : { [id.get(LEGACY + sides[i].m.id) ?? LEGACY + sides[i].m.id]: b.endBalance };
  };
  const balances: Row[] = [];
  for (const ym of Array.from(new Set([...A.balances, ...B.balances].map(ymOf))).sort((a, b) => a - b)) {
    const rows = sides.map((s) => s.d.balances.find((b) => ymOf(b) === ym)); const [x, y] = rows.map((r, i) => detail(i, r));
    const all = { ...(y ?? {}), ...(x ?? {}) }; // compte commun présent des deux côtés : une fois
    // Compte commun détaillé chez l'un, noyé dans le total de l'autre : le total des deux n'est pas connu
    const blurred = same("account").length > 0 && [x, y].some((d) => d && Object.keys(d).some((k) => k.startsWith(LEGACY)));
    const known = (x != null || blank[0]) && (y != null || blank[1]) && (x ?? y) != null && !blurred; const [s0, s1] = rows.map((r) => r?.startBalance ?? null);
    balances.push({ year: Math.floor((ym - 1) / 12), month: ((ym - 1) % 12) + 1, accountBalances: Object.keys(all).length ? all : null,
      endBalance: known ? r2(Object.values(all).reduce((t, v) => t + v, 0)) : null, startBalance: known && (s0 != null || blank[0]) && (s1 != null || blank[1]) && !same("account").length ? r2((s0 ?? 0) + (s1 ?? 0)) : null,
      confirmedAt: known && (rows[0]?.confirmedAt || blank[0]) && (rows[1]?.confirmedAt || blank[1]) ? (rows[1]?.confirmedAt ?? rows[0]?.confirmedAt ?? null) : null });
  }

  // Titres : un seul par ISIN ou symbole ; cours réunis
  const instruments: Row[] = []; const titles: Record<string, string[]> = {};
  for (const s of sides) for (const t of s.d.instruments) {
    const x = s.m === members[0] ? undefined : instruments.find((q) => (t.isin && q.isin === t.isin) || (t.ticker && q.ticker === t.ticker));
    if (!x) { instruments.push({ ...t, id: nid(t.id) }); titles[nid(t.id)] = [t.id]; continue; }
    id.set(t.id, x.id); titles[x.id].push(t.id);
    Object.assign(x, { isin: x.isin ?? (instruments.some((q) => q !== x && q.isin === t.isin) ? null : t.isin), ticker: x.ticker ?? (instruments.some((q) => q !== x && q.ticker === t.ticker) ? null : t.ticker), isEmployer: x.isEmployer || t.isEmployer, isPensionSavings: x.isPensionSavings || t.isPensionSavings, ter: x.ter ?? t.ter,
      assetClass: x.assetClass ?? t.assetClass, region: x.region ?? t.region, sector: x.sector ?? t.sector, tobClass: x.tobClass ?? t.tobClass, type: x.type === "unclassified" ? t.type : x.type });
  }
  const prices: Row[] = []; const seenPrice = new Set<string>();
  for (const s of sides) for (const p of s.d.prices) { const i = ref(p.instrumentId); const k = `${i}|${dayOf(p.date)}|${p.source}`; if (!i || seenPrice.has(k)) continue; seenPrice.add(k); prices.push({ ...p, id: newId(), instrumentId: i }); }
  const transactions = sides.flatMap((s) => s.d.transactions.map((t) => ({ ...t, id: nid(t.id), instrumentId: ref(t.instrumentId), ownerId: s.m.id })));
  const dividends = sides.flatMap((s) => s.d.dividends.map((v) => ({ ...v, id: newId(), instrumentId: ref(v.instrumentId), ownerId: s.m.id })));

  // Biens et prêts
  const union = (xs: Row[], ys: Row[], key: (r: Row) => string) => { const k = new Set(xs.map(key)); return [...xs, ...ys.filter((y) => !k.has(key(y)))].map((r) => ({ ...r, id: newId() })); };
  const assets: Row[] = [];
  for (const s of sides) for (const a of s.d.assets) {
    if (twin.has(a.id)) continue; const y = twinOf.get(a.id); const pa = a.ownershipPct ?? 100, pb = y?.ownershipPct ?? 100;
    assets.push({ ...a, id: nid(a.id), ownerId: ownerOf(a, s.m), pastOwnerId: wasOf(a, s.m), ...(y ? { ownershipPct: pa === 100 || pb === 100 ? 100 : Math.min(100, pa + pb) } : {}), valuations: union(a.valuations ?? [], y?.valuations ?? [], (v) => dayOf(v.date)) });
  }
  const debts: Row[] = []; const linked = new Set<string>();
  for (const s of sides) for (const d of s.d.debts) {
    if (twin.has(d.id)) continue; const y = twinOf.get(d.id); let cat = ref(d.linkedCategoryId) ?? ref(y?.linkedCategoryId);
    if (cat && linked.has(cat)) cat = null; if (cat) linked.add(cat);
    debts.push({ ...d, id: nid(d.id), ownerId: ownerOf(d, s.m), pastOwnerId: wasOf(d, s.m), assetId: ref(d.assetId) ?? ref(y?.assetId), linkedCategoryId: cat, prepayments: union(d.prepayments ?? [], y?.prepayments ?? [], (p) => `${dayOf(p.date)}|${p.amount}`) });
  }

  // Objectifs
  const goals: Row[] = [];
  const linkedCat = (i: number, name: string | null | undefined) => { const c = name ? sides[i].d.categories.find((q) => q.name === name) : null; return c ? mapCategory(i, c.group, c.name) : name ?? null; };
  for (const s of sides) for (const g of s.d.goals) {
    if (twin.has(g.id)) continue; const y = twinOf.get(g.id);
    const lines = (g.lines ?? []).map((l: Row) => ({ ...l, id: nid(l.id) }));
    for (const l of y?.lines ?? []) { const x = (g.lines ?? []).find((q: Row) => norm(q.name) === norm(l.name)); if (x) id.set(l.id, nid(x.id)); else lines.push({ ...l, id: nid(l.id), order: lines.length }); }
    const sources = [...(g.sources ?? []), ...(y?.sources ?? [])].map((q: Row): Row => ({ ...q, ...(q.ref ? { ref: ref(q.ref) ?? q.ref } : {}) })).filter((q, i, all) => all.findIndex((z) => z.kind === q.kind && z.ref === q.ref) === i);
    goals.push({ ...g, id: nid(g.id), ownerId: ownerOf(g, s.m), debtId: ref(g.debtId), linkedCategory: linkedCat(sides.indexOf(s), g.linkedCategory), sources: sources.length ? sources : null, lines,
      contributions: [...(g.contributions ?? []), ...(y?.contributions ?? [])].map((c: Row) => ({ ...c, id: newId() })) });
  }

  // Charges fixes : deux de même nom dans une charge « comptée une fois » n'en font qu'une
  const fixedCosts: Row[] = [];
  sides.forEach((s, i) => {
    for (const f of s.d.fixedCosts) {
      const category = mapCategory(i, "fixes", f.category);
      const x = i === 1 && sameCost.has(norm(f.category)) ? fixedCosts.find((q) => q.category === category && (norm(q.name) === norm(f.name) || q.frequency === f.frequency)) : undefined;
      if (x) { id.set(f.id, x.id); x.pastOwnerId = null; continue; }
      fixedCosts.push({ ...f, id: nid(f.id), category, debtId: ref(f.debtId), pastOwnerId: s.m.id });
    }
  });

  // Saisie : montants du mois, lignes datées, dépenses prévues
  const key = (e: Row, category: string) => `${ymOf(e)}|${e.group}|${category}|${e.subCategory ?? ""}`;
  const entries = new Map<string, Row>(); const days: Row[] = []; const dropped = new Set<string>();
  const parts = new Map<string, Record<string, number>>(); // charge d'un mois → montant sans date de chacun (avant : chacun le sien)
  sides.forEach((s, i) => {
    for (const e of s.d.entries) {
      const category = mapCategory(i, e.group, e.category), k = key(e, category), x = entries.get(k);
      const projectId = ref(e.projectId), projectLineId = ref(e.projectLineId);
      if (!x) { if (e.group !== "revenus") parts.set(k, { [s.m.id]: e.undated ?? e.amount }); entries.set(k, { ...e, id: newId(), category, projectId, projectLineId, transactionId: ref(e.transactionId) }); continue; }
      if (i === 1 && e.group === "fixes" && sameCost.has(norm(e.category))) { dropped.add(k); parts.delete(k); continue; } // même charge saisie des deux côtés : déjà commune
      // Deux projets différents (ou un seul lié) : la part liée devient une ligne datée du dernier jour du mois, pour ne pas
      // attribuer au projet la dépense de l'autre
      const apart = (x.projectId ?? null) !== projectId || (x.projectLineId ?? null) !== projectLineId;
      const own = (r: Row) => r.undated ?? r.amount; let xu = own(x), eu = own(e);
      if (apart && e.group !== "epargne") {
        const last = `${e.year}-${String(e.month).padStart(2, "0")}-${new Date(e.year, e.month, 0).getDate()}`;
        const pin = (r: Row, m: Member, p: string | null, l: string | null, v: number) => { if (!p || v <= 0) return v; days.push({ id: newId(), pastOwnerId: r.group === "revenus" ? null : m.id, date: last, year: e.year, month: e.month, group: r.group, category, subCategory: e.subCategory ?? "", amount: r2(v), note: null, projectId: p, projectLineId: l }); return 0; };
        xu = pin(x, sides[0].m, x.projectId, x.projectLineId, xu); eu = pin(e, s.m, projectId, projectLineId, eu);
      }
      const amount = r2(x.amount + e.amount), undated = r2(xu + eu);
      if (e.group !== "revenus") parts.set(k, { [sides[0].m.id]: xu, [s.m.id]: eu });
      Object.assign(x, { amount, undated: Math.abs(undated - amount) < 0.005 ? null : undated, tags: Array.from(new Set([...(x.tags ?? []), ...(e.tags ?? [])])), ...(apart ? { projectId: null, projectLineId: null } : {}), transactionId: x.transactionId ?? ref(e.transactionId) });
    }
  });
  parts.forEach((p, k) => { const t = Object.values(p).reduce((a, v) => a + v, 0), n = Object.keys(p).length; entries.get(k)!.pastShare = t ? Object.fromEntries(Object.entries(p).map(([m, v]) => [m, v / t])) : n === 1 ? Object.fromEntries(Object.keys(p).map((m) => [m, 1])) : null; });
  const gone = new Set<string>();
  sides.forEach((s, i) => {
    for (const d of s.d.days) {
      const category = mapCategory(i, d.group, d.category);
      if (i === 1 && dropped.has(key(d, category))) { gone.add(d.id); continue; }
      days.push({ ...d, id: nid(d.id), category, pastOwnerId: d.group === "revenus" || dropped.has(key(d, category)) ? null : s.m.id, projectId: ref(d.projectId), projectLineId: ref(d.projectLineId), accountId: ref(d.accountId), fixedCostId: ref(d.fixedCostId) });
    }
  });
  const planned = sides.flatMap((s, i) => s.d.planned.filter((p) => !(p.paidEntryId && gone.has(p.paidEntryId))).map((p) => ({ ...p, id: newId(), category: mapCategory(i, p.group, p.category), pastOwnerId: p.group === "revenus" ? null : s.m.id, projectId: ref(p.projectId), paidEntryId: ref(p.paidEntryId) })));

  // Débuts de mois : additionnés s'ils sont connus des deux côtés
  const both = (a: number | null | undefined, b: number | null | undefined) => (a == null || b == null ? null : r2(a + b));
  const flowOf = (f: Row | undefined) => (f ? { fixedConfirmed: f.fixedConfirmed ?? null, expectedIncome: f.expectedIncome ?? null, savingsGoal: f.savingsGoal ?? null, startConfirmedAt: f.startConfirmedAt ? new Date(f.startConfirmedAt).toISOString() : null } : null);
  const monthFlows = Array.from(new Set([...A.monthFlows, ...B.monthFlows].map(ymOf))).sort((a, b) => a - b).map((ym) => { const [f, g] = sides.map((s) => s.d.monthFlows.find((q) => ymOf(q) === ym)); const [pf, pg] = [flowOf(f), flowOf(g)];
    return { year: Math.floor((ym - 1) / 12), month: ((ym - 1) % 12) + 1, fixedConfirmed: both(f?.fixedConfirmed, g?.fixedConfirmed), expectedIncome: both(f?.expectedIncome, g?.expectedIncome), savingsGoal: both(f?.savingsGoal, g?.savingsGoal),
      startConfirmedAt: f?.startConfirmedAt && g?.startConfirmedAt ? g.startConfirmedAt : null, past: { ...(pf ? { [members[0].id]: pf } : {}), ...(pg ? { [members[1].id]: pg } : {}) } }; });

  // Plan : la version active de chacun, réunies ligne par ligne
  const lineKey = (i: number, k: string): string => {
    const m = /^(rev|fix|var):cat:(.+)$/.exec(k); if (m) return `${m[1]}:cat:${mapCategory(i, m[1] === "rev" ? "revenus" : m[1] === "fix" ? "fixes" : "variables", m[2])}`;
    const o = /^(fix:fc|proj:goal|rev:inv):(.+)$/.exec(k); return o ? `${o[1]}:${id.get(o[2]) ?? o[2]}` : k;
  };
  const mapLine = (i: number, l: Row): Row => {
    const salary = l.key.startsWith("rev:salary"); const k = salary ? `${l.key}:${sides[i].m.id}` : lineKey(i, l.key); const cat = /^rev:cat:(.+)$/.exec(k);
    return { ...l, key: k, label: cat ? cat[1] : salary ? withName(l.label, sides[i].m.name) : l.label, person: l.group === "revenus" ? sides[i].m.id : l.person ?? null,
      parentKey: l.parentKey ? (l.parentKey.startsWith("rev:salary") ? `${l.parentKey}:${sides[i].m.id}` : lineKey(i, l.parentKey)) : null, sourceId: cat ? cat[1] : l.sourceKind === "category" ? k.split(":").slice(2).join(":") : l.sourceId ? id.get(l.sourceId) ?? l.sourceId : null };
  };
  const versions: Row[] = [];
  const actives = (d: Dataset) => d.versions.filter((v) => v.status === "active");
  const groupKey = (v: Row) => `${v.baseYear}|${v.type}`;
  for (const gk of Array.from(new Set([...actives(A), ...actives(B)].map(groupKey)))) {
    const vs = sides.map((s) => actives(s.d).filter((v) => groupKey(v) === gk).sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))[0]);
    const base = vs[0] ?? vs[1]!; const lines = new Map<string, Row>();
    vs.forEach((v, i) => { for (const raw of v?.lines ?? []) {
      const l = mapLine(i, raw); const once = l.group === "fixes" && sameCost.has(norm(l.key.split(":").slice(2).join(":")));
      const cells = (l.cells ?? []).map((c: Row) => ({ ...c })); const x = lines.get(l.key);
      if (!x) { lines.set(l.key, { ...l, order: lines.size, cells }); continue; }
      if (once) continue;
      for (const c of cells) { const j = x.cells.findIndex((q: Row) => q.year === c.year); if (j < 0) x.cells.push(c); else x.cells[j] = addCell(x.cells[j], c); }
    } });
    versions.push({ ...base, id: newId(), checks: null, lines: Array.from(lines.values()).map((l) => ({ ...l, id: newId() })) });
  }
  const mapDriver = (i: number, d: Row) => ({ ...d, id: newId(), target: d.target ? lineKey(i, d.target) : null });
  const drivers = A.drivers.map((d) => mapDriver(0, d)); const planYears = new Set(A.drivers.map((d) => d.planYear));
  for (const d of B.drivers) if (!planYears.has(d.planYear) || d.target?.startsWith("rev:cat:")) drivers.push(mapDriver(1, d));
  const events: Row[] = [];
  sides.forEach((s, i) => { for (const e of s.d.events) { if (events.some((x) => x.date === e.date && norm(x.label) === norm(e.label))) continue;
    events.push({ ...e, id: newId(), effects: (e.effects ?? []).map((f: Row) => (typeof f.line === "string" ? { ...f, line: lineKey(i, f.line) } : f)) }); } });
  const plans = [...((A.preferences?.employerPlans as Row[]) ?? []), ...((B.preferences?.employerPlans as Row[]) ?? [])].slice(0, 10);
  const S: Dataset = { categories, balances, entries: Array.from(entries.values()), days, planned, fixedCosts, instruments, titles, prices, transactions, dividends, assets, debts, accounts, goals, monthFlows, versions, drivers, events,
    scenarios: sides.flatMap((s) => s.d.scenarios.map((x) => ({ ...x, id: newId() }))), planSettings: A.planSettings ?? B.planSettings, preferences: { ...(A.preferences ?? B.preferences ?? {}), ...(plans.length ? { employerPlans: plans } : {}) } };
  if (from) S.fixedCosts.push(...missingCharges(S, members, from, sameCost).map((c) => ({ ...c, id: newId() })));
  return S;
}

// ---------- Même charge, planifiée par l'un et saisie par l'autre ----------
/** Chacun paie son loyer ; l'un l'a planifié, l'autre le saisit chaque mois. Réunis sous le même intitulé, la charge planifiée
 *  dirait à elle seule ce qui est dû : le montant de l'autre disparaîtrait du mois et du plan. Sa part est donc planifiée aussi,
 *  à son montant habituel (lib/calendar/usual, sur ses propres mois), le même jour, à partir du premier mois commun (aperçu d'une fusion prévue : dès maintenant, sinon le plan perdrait
 *  les mois d'ici là). */
export function missingCharges(S: Dataset, members: Member[], from: string, once: Set<string> = new Set(), /** mois en cours (AAAA-MM) */ now = localToday().slice(0, 7)): Row[] {
  const [y, m] = from.split("-").map(Number); const at = { year: y, month: m }; const out: Row[] = []; const [ny, nm] = (from < now ? from : now).split("-").map(Number);
  const live = S.fixedCosts.filter((f) => f.confirmed && !f.archived && f.frequency === "monthly" && !(f.endDate && f.endDate < `${from}-01`));
  for (const p of members) {
    const c = viewContext(p, S, from); const mine = S.entries.filter((e) => e.group === "fixes" && ymKey(e as { year: number; month: number }) < from).map((e) => viewRow("MonthEntry", e, c)).filter((e): e is Row => e != null);
    for (const u of usualLines(mine as any[], at, { year: ny, month: nm })) {
      if (u.group !== "fixes" || once.has(norm(u.category))) continue;
      const theirs = live.filter((f) => f.category === u.category); const twin = theirs.find((f) => f.pastOwnerId !== p.id && f.pastOwnerId != null);
      if (!twin || S.fixedCosts.some((f) => f.category === u.category && f.pastOwnerId === p.id)) continue;
      out.push({ name: u.category, category: u.category, amount: u.amount, dayOfMonth: twin.dayOfMonth, frequency: "monthly", startYear: ny, startMonth: nm, endDate: null, debtId: null, autoPaid: false, provision: false, confirmed: true, archived: false, pastOwnerId: p.id });
    }
  }
  return out;
}

// ---------- Vue par personne : contexte, et séparation ----------
export function viewContext(owner: Member, d: Pick<Dataset, "categories" | "accounts" | "goals"> & { days?: Row[] }, from: string | null = null): ViewContext {
  const own = (r: Row) => (r.ownerId ?? null) as Owner;
  return { owner: owner.id, name: owner.name, revenue: new Map(d.categories.filter((c) => c.group === "revenus").map((c) => [c.name, own(c)])), accounts: new Map(d.accounts.map((a) => [a.id, own(a)])), goals: new Map(d.goals.map((g) => [g.id, own(g)])),
    from, pastAccounts: new Map(d.accounts.flatMap((a) => (a.pastOwnerId ? [[a.id, a.pastOwnerId as string]] : []))), dated: d.days ? datedBefore(d.days, owner.id, from) : undefined };
}
/** Séparation : chacun repart avec ce que montrait sa vue (à lui en entier, moitié du commun, et ses dépenses d'avant). Biens,
 *  prêts et comptes gardent leur part actuelle à toutes les dates : son patrimoine passé ne contient pas de marche. */
export function splitDataset(S: Dataset, owner: Member, newId: () => string, from: string | null = null): Dataset {
  const c: ViewContext = { ...viewContext(owner, S, from), constantStock: true }; const id = new Map<string, string>();
  const nid = (old: string) => { let n = id.get(old); if (!n) { n = newId(); id.set(old, n); } return n; };
  const ref = (old: string | null | undefined) => (old ? id.get(old) ?? null : null);
  const take = (model: string, rows: Row[]): Row[] => rows.map((r) => viewRow(model, r, c)).filter((r): r is Row => r != null).map(({ pastOwnerId: _o, pastShare: _s, past: _p, ...r }) => ("ownerId" in r ? { ...r, ownerId: null } : r));
  const fresh = (rows: Row[] | undefined): Row[] => (rows ?? []).map((r) => ({ ...r, id: nid(r.id) }));
  const categories = fresh(take("Category", S.categories)), accounts = fresh(take("BankAccount", S.accounts)).map((a) => ({ ...a, categoryIds: (a.categoryIds ?? []).flatMap((n: string) => (id.has(n) ? [id.get(n)!] : S.categories.some((q) => q.id === n) ? [] : !c.revenue.has(n) || c.revenue.get(n) == null ? [n] : c.revenue.get(n) === owner.id ? [shortRevenue(n, owner.name)] : [])) }) as Row), instruments = fresh(S.instruments), assets = fresh(take("PrivateInvestment", S.assets)).map((a) => ({ ...a, valuations: fresh(a.valuations) }));
  const debts = fresh(take("Debt", S.debts)).map((d) => ({ ...d, assetId: ref(d.assetId), linkedCategoryId: ref(d.linkedCategoryId), prepayments: fresh(d.prepayments) }));
  const goals = fresh(take("Goal", S.goals)).map((g) => ({ ...g, debtId: ref(g.debtId), lines: fresh(g.lines), contributions: fresh(g.contributions), sources: g.sources?.map((q: Row) => ({ ...q, ...(q.ref ? { ref: ref(q.ref) ?? q.ref } : {}) })) ?? null }));
  const fixedCosts = fresh(take("FixedCost", S.fixedCosts)).map((f) => ({ ...f, debtId: ref(f.debtId) }));
  const transactions = fresh(take("Transaction", S.transactions)).map((t) => ({ ...t, instrumentId: ref(t.instrumentId) }));
  const days = fresh(take("DayEntry", S.days)).map((d) => ({ ...d, projectId: ref(d.projectId), projectLineId: ref(d.projectLineId), accountId: ref(d.accountId), fixedCostId: ref(d.fixedCostId) }));
  const lineKey = (k: string) => { const o = /^(fix:fc|proj:goal|rev:inv):(.+)$/.exec(k); return o ? `${o[1]}:${id.get(o[2]) ?? o[2]}` : k; };
  return {
    categories, accounts, instruments, assets, debts, goals, fixedCosts, transactions, days,
    balances: take("MonthBalance", S.balances).map((b) => { const ab = b.accountBalances as Record<string, number> | null; const plain = ab && Object.keys(ab).every((k) => id.has(k));
      return { ...b, accountBalances: plain ? Object.fromEntries(Object.entries(ab).map(([k, v]) => [id.get(k)!, v])) : null }; }),
    entries: take("MonthEntry", S.entries).map((e) => ({ ...e, id: newId(), projectId: ref(e.projectId), projectLineId: ref(e.projectLineId), transactionId: ref(e.transactionId) })),
    planned: take("PlannedItem", S.planned).map((p) => ({ ...p, id: newId(), projectId: ref(p.projectId), paidEntryId: ref(p.paidEntryId) })),
    titles: Object.fromEntries(S.instruments.map((t) => [nid(t.id), [t.id]])), prices: S.prices.map((p) => ({ ...p, id: newId(), instrumentId: ref(p.instrumentId) })), dividends: take("Dividend", S.dividends).map((v) => ({ ...v, id: newId(), instrumentId: ref(v.instrumentId) })),
    monthFlows: take("MonthFlow", S.monthFlows),
    versions: take("PlanVersion", S.versions).map((v) => ({ ...v, id: newId(), lines: v.lines.map((l: Row) => ({ ...l, id: newId(), key: lineKey(l.key), parentKey: l.parentKey ? lineKey(l.parentKey) : null, sourceId: l.sourceId ? id.get(l.sourceId) ?? l.sourceId : null, person: l.person === owner.id ? "0" : l.person ?? null })) })),
    drivers: take("PlanDriver", S.drivers).map((d) => ({ ...d, id: newId(), target: d.target ? lineKey(d.target) : null })),
    events: take("LifeEvent", S.events).map((e) => ({ ...e, id: newId(), effects: (e.effects ?? []).map((f: Row) => (typeof f.line === "string" ? { ...f, line: lineKey(f.line) } : f)) })),
    scenarios: S.scenarios.map((x) => ({ ...x, id: newId() })), planSettings: S.planSettings, preferences: S.preferences,
  };
}
