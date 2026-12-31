// Impôts à deux (pur, testé : tests/couple-tax.test.ts). Deux profils fiscaux, celui de chacun, deviennent :
//  • « ensemble » : UNE déclaration commune — un seul profil à deux personnes, calculé par le même moteur (lib/tax/engine.ts) ;
//  • « séparément » : DEUX déclarations, chacun la sienne, additionnées pour le total du couple.
// Qui dépose une déclaration commune n'est pas un choix : mariés et cohabitants légaux, sauf l'année du mariage, de la
// déclaration de cohabitation ou de la séparation (`legalMode`). L'autre mode reste affichable, comme simulation.
// Rien n'est supposé : un champ rempli par une seule personne vaut pour le couple ; deux réponses différentes sont signalées.
import { sameNameKey } from "@/lib/fplan/adapters";
import { r2 } from "@/lib/num";
import { buildAppData, fillSalary, initialProfile, withLinkedData, type SnapshotLike } from "@/lib/tax/appData";
import { computeTax, emptyAppData, type AppTaxData, type TaxResult } from "@/lib/tax/engine";
import type { InterestLine } from "@/lib/tax/investments";
import type { TaxParam } from "@/lib/tax/params";
import { completeness, emptyPerson, type Dependant, type MissingItem, type Property, type TaxProfile } from "@/lib/tax/profile";
import type { SalarySummary } from "@/lib/tax/salary";

export type TaxMode = "joint" | "separate";
export type TaxShare = { id: string; name: string; profile: TaxProfile | null; /** salaire de l'année, cumulé */ salary: SalarySummary | null; /** partenaire décrit dans son profil et ses fiches de paie, si l'autre n'a encore rien rempli */ partnerSalary: SalarySummary | null; interest: InterestLine[] };
export type Note = { key: string; label: string };

const known = <T,>(...xs: (T | null | undefined)[]) => xs.filter((x): x is T => x != null);
const add = (...xs: (number | null | undefined)[]): number | null => { const k = known(...xs); return k.length ? r2(k.reduce((a, b) => a + b, 0)) : null; };
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

/** Ce que prévoit la loi pour l'année ; null = pas encore dit, ou deux réponses différentes. */
export function legalMode(a: TaxProfile | null, b: TaxProfile | null): { mode: TaxMode | null; note: Note | null } {
  const said = known(a, b).filter((p) => p.marital != null); if (!said.length) return { mode: null, note: { key: "marital", label: "État civil" } };
  const couple = said.map((p) => p.marital === "married" || p.marital === "legal_cohab");
  if (couple.some((x) => x !== couple[0])) return { mode: null, note: { key: "marital", label: "État civil différent dans vos deux profils" } };
  if (!couple[0]) return { mode: "separate", note: null };
  const changed = known(...said.map((p) => p.statusChangedThisYear)); if (!changed.length) return { mode: null, note: { key: "statusChanged", label: "Changement d'état civil cette année ?" } };
  if (changed.some((x) => x !== changed[0])) return { mode: null, note: { key: "statusChanged", label: "Changement d'état civil : deux réponses différentes" } };
  return { mode: changed[0] ? "separate" : "joint", note: null };
}

/** Même personne à charge dans les deux profils : même prénom, ou prénom absent et même année de naissance. */
const sameDependant = (x: Dependant, y: Dependant) => x.kind === y.kind && (x.label.trim() && y.label.trim() ? sameNameKey(x.label) === sameNameKey(y.label) && (x.birthYear == null || y.birthYear == null || x.birthYear === y.birthYear) : x.birthYear != null && x.birthYear === y.birthYear);
const sameProperty = (x: Property, y: Property) => x.use === y.use && ((x.cadastralIncome != null && y.cadastralIncome != null ? Math.abs(x.cadastralIncome - y.cadastralIncome) < 1 : x.use === "own_home") || (!!x.label.trim() && sameNameKey(x.label) === sameNameKey(y.label)));
/** Deux montants de la même chose : le même montant est la même pièce ; sinon deux paiements, additionnés. */
const paid = (x: number | null, y: number | null) => (x != null && y != null && Math.abs(x - y) < 0.005 ? x : add(x, y));

/** Un seul profil pour une déclaration commune. `people` : prénoms, dans l'ordre des profils. */
export function jointProfile(a: TaxProfile, b: TaxProfile, people: [string, string]): { profile: TaxProfile; notes: Note[] } {
  const A = clone(a), B = clone(b); const notes: Note[] = [];
  const one = <K extends keyof TaxProfile>(k: K, label: string): TaxProfile[K] => { const x = A[k], y = B[k]; if (x != null && y != null && x !== y && !(typeof x === "string" && sameNameKey(x) === sameNameKey(String(y)))) notes.push({ key: k, label: `${label} : deux réponses différentes` }); return (x ?? y) as TaxProfile[K]; };
  const persons = [A, B].map((p, i) => { const x = { ...p.persons[0], label: people[i] }; if (!p.annualize && x.employee) x.employee = { ...x.employee, monthsCovered: null }; return x; }); // projection sur 12 mois : réglage de chacun

  const dependants = A.dependants.map((x) => ({ ...x })); const left = [...B.dependants];
  for (const x of dependants) {
    const k = left.findIndex((y) => sameDependant(x, y)); if (k < 0) continue; const [y] = left.splice(k, 1);
    Object.assign(x, { label: x.label || y.label, birthYear: x.birthYear ?? y.birthYear, disabled: x.disabled ?? y.disabled, coParenting: x.coParenting == null ? y.coParenting : y.coParenting == null ? x.coParenting : x.coParenting && y.coParenting,
      netResources: x.netResources ?? y.netResources, childcarePaid: paid(x.childcarePaid, y.childcarePaid), childcareDays: paid(x.childcareDays, y.childcareDays) });
  }
  const properties = A.properties.map((x) => ({ ...x })); const at = new Map<number, number>(); // bien de B → sa place
  B.properties.forEach((y, k) => {
    const i = properties.findIndex((x, n) => n < A.properties.length && !Array.from(at.values()).includes(n) && sameProperty(x, y)); if (i < 0) { at.set(k, properties.push({ ...y }) - 1); return; }
    const x = properties[i]; at.set(k, i); const sx = x.sharePct ?? 100, sy = y.sharePct ?? 100;
    Object.assign(x, { label: x.label || y.label, region: x.region ?? y.region, cadastralIncome: x.cadastralIncome ?? y.cadastralIncome, sharePct: sx >= 100 || sy >= 100 ? 100 : Math.min(100, sx + sy), rentReceived: paid(x.rentReceived, y.rentReceived),
      provincialOpc: x.provincialOpc ?? y.provincialOpc, municipalOpc: x.municipalOpc ?? y.municipalOpc, propertyTaxReal: x.propertyTaxReal ?? y.propertyTaxReal });
    if (x.propertyTaxReal != null && y.propertyTaxReal != null && Math.abs(x.propertyTaxReal - y.propertyTaxReal) >= 0.005) { x.propertyTaxReal = Math.max(x.propertyTaxReal, y.propertyTaxReal); notes.push({ key: `ov${i}`, label: `Précompte immobilier${x.label ? ` de ${x.label}` : ""} : deux montants différents` }); }
  });
  // Même prêt des deux côtés : même dette, ou même nom et même année
  const mortgages = A.mortgages.map((x) => ({ ...x }));
  for (const y of B.mortgages) {
    const i = y.propertyIndex == null ? null : at.get(y.propertyIndex) ?? null; const x = mortgages.find((q, n) => n < A.mortgages.length && ((y.debtId != null && q.debtId === y.debtId) || (sameNameKey(q.label) === sameNameKey(y.label) && q.contractYear === y.contractYear)));
    if (!x) { mortgages.push({ ...y, propertyIndex: i }); continue; }
    Object.assign(x, { propertyIndex: x.propertyIndex ?? i, contractYear: x.contractYear ?? y.contractYear, interestPaid: paid(x.interestPaid, y.interestPaid), capitalPaid: paid(x.capitalPaid, y.capitalPaid), insurancePaid: paid(x.insurancePaid, y.insurancePaid), regionalBenefitClaimed: paid(x.regionalBenefitClaimed, y.regionalBenefitClaimed) });
  }
  const union = <T extends { label: string }>(xs: T[], ys: T[], same: (x: T, y: T) => boolean) => [...xs, ...ys.filter((y) => !xs.some((x) => !!x.label.trim() && sameNameKey(x.label) === sameNameKey(y.label) && same(x, y)))];
  const yes = (x: boolean | null, y: boolean | null) => (x || y ? true : x == null || y == null ? null : false);
  const profile: TaxProfile = {
    version: 1, region: one("region", "Région"), municipality: one("municipality", "Commune"), municipalRate: one("municipalRate", "Taux communal"), taxResidentBE: one("taxResidentBE", "Résident fiscal belge"),
    marital: A.marital ?? B.marital ?? null, statusChangedThisYear: false, singleParent: null, persons, dependants: [...dependants, ...left].slice(0, 12), properties: properties.slice(0, 10),
    propertiesConfirmed: A.propertiesConfirmed && B.propertiesConfirmed ? true : null, mortgages: mortgages.slice(0, 10), vehicles: union(A.vehicles, B.vehicles, () => true).slice(0, 6), otherLevies: union(A.otherLevies, B.otherLevies, (x, y) => x.amount === y.amount).slice(0, 12),
    prepayments: add(A.prepayments, B.prepayments), reporting: { foreignAccounts: yes(A.reporting.foreignAccounts, B.reporting.foreignAccounts), declaredCPC: A.reporting.declaredCPC === false || B.reporting.declaredCPC === false ? false : A.reporting.declaredCPC ?? B.reporting.declaredCPC, foreignLifeInsurance: yes(A.reporting.foreignLifeInsurance, B.reporting.foreignLifeInsurance) },
    indirect: { enabled: A.indirect.enabled || B.indirect.enabled, categories: Array.from(new Set([...A.indirect.categories, ...B.indirect.categories])) }, allowProvisional: A.allowProvisional || B.allowProvisional, annualize: true,
  };
  return { profile, notes };
}
/** La déclaration d'une seule personne : son partenaire décrit dans le profil n'y entre pas. */
export function ownProfile(p: TaxProfile, name: string): TaxProfile {
  const x = clone(p); return { ...x, persons: [{ ...x.persons[0], label: name }], ...(x.marital === "married" || x.marital === "legal_cohab" ? { statusChangedThisYear: true } : {}) };
}

/** Données des autres modules réunies : les exonérations de chacun sont calculées AVANT l'addition (elles sont personnelles). */
export function joinApp(a: AppTaxData, b: AppTaxData, people: [string, string]): AppTaxData {
  const out = emptyAppData();
  out.pensionSavingsByPerson = [a.pensionSavingsFromInvestments, b.pensionSavingsFromInvestments];
  if (a.dividends || b.dividends) { const d = known(a.dividends, b.dividends); const ok = d.every((x) => x.recoverable != null); out.dividends = { gross: add(...d.map((x) => x.gross))!, withheld: add(...d.map((x) => x.withheld))!, recoverable: ok ? add(...d.map((x) => x.recoverable)) : null, ...(ok ? {} : { reason: d.find((x) => x.reason)?.reason }) }; }
  out.tob = a.tob || b.tob ? { paid: (a.tob?.paid ?? 0) + (b.tob?.paid ?? 0) } : null; out.tobByMonth = a.tobByMonth.map((v, m) => v + b.tobByMonth[m]); out.reynders = add(a.reynders, b.reynders);
  if (a.cgt || b.cgt) { const c = known(a.cgt, b.cgt); const all = (f: (x: (typeof c)[number]) => number | null) => (c.some((x) => f(x) == null) ? null : add(...c.map(f)));
    out.cgt = { estimatedTax: all((x) => x.estimatedTax), withheld: add(...c.map((x) => x.withheld))!, net: add(...c.map((x) => x.net))!, exemption: all((x) => x.exemption), unusedExemption: all((x) => x.unusedExemption), ratePct: c[0].ratePct, reason: c.find((x) => x.reason)?.reason, incomplete: c.flatMap((x) => x.incomplete ?? []) }; }
  out.unrealizedGain = add(a.unrealizedGain, b.unrealizedGain); out.securitiesAccountValue = add(a.securitiesAccountValue, b.securitiesAccountValue);
  out.securitiesAccounts = [a, b].flatMap((x, i) => (x.securitiesAccountValue ? [{ label: people[i], value: x.securitiesAccountValue }] : []));
  if (a.employerEquity || b.employerEquity) { const e = known(a.employerEquity, b.employerEquity); out.employerEquity = { recognized: add(...e.map((x) => x.recognized))!, estimated: add(...e.map((x) => x.estimated))!, payrollWithheld: add(...e.map((x) => x.payrollWithheld))! }; }
  for (const l of [...a.loans, ...b.loans]) { const x = out.loans.find((q) => q.debtId === l.debtId); if (x) { x.interest += l.interest; x.capital += l.capital; } else out.loans.push({ ...l }); }
  for (const e of [a.expensesByCategory, b.expensesByCategory]) for (const [k, v] of Object.entries(e)) out.expensesByCategory[k] = (out.expensesByCategory[k] ?? 0) + v;
  return out;
}

/** Intérêts déclarés par chacun, sous son prénom. Ceux que l'un a notés pour l'autre ne comptent que si l'autre n'en a noté aucun. */
export function joinInterest(a: TaxShare, b: TaxShare): InterestLine[] {
  const of = (me: TaxShare, other: TaxShare) => me.interest.flatMap((l) => {
    const h = sameNameKey(l.holder); if (["moi", "", sameNameKey(me.name)].includes(h)) return [{ ...l, holder: me.name }];
    const theirs = ["partenaire", "conjoint", "conjointe", sameNameKey(other.name)].includes(h); return theirs ? (other.interest.length ? [] : [{ ...l, holder: other.name }]) : [l]; });
  return [...of(a, b), ...of(b, a)];
}

/** Deux déclarations présentées ensemble : chaque ligne porte son prénom, chaque total est la somme des deux. */
export function addResults(x: TaxResult, y: TaxResult, people: [string, string]): TaxResult {
  const named = (r: TaxResult, i: number) => r.lines.map((l) => ({ ...l, id: i ? `${l.id}~1` : l.id, label: l.label.endsWith(` — ${people[i]}`) ? l.label : `${l.label} — ${people[i]}`, ...(l.person != null ? { person: i } : {}) }));
  const burden = [...x.burden.map((b) => ({ ...b }))]; for (const b of y.burden) { const q = burden.find((z) => z.key === b.key); if (q) q.amount = r2(q.amount + b.amount); else burden.push({ ...b }); }
  const S = (f: (r: TaxResult) => number) => r2(f(x) + f(y)); const result = S((r) => r.ipp.result); const gross = S((r) => r.grossIncome), total = S((r) => r.totalBurden); const indirect = burden.find((b) => b.key === "indirect")?.amount ?? 0;
  const params = [...x.params, ...y.params.filter((p) => !x.params.some((q) => q.key === p.key && q.value === p.value))];
  return { ...x, joint: false, complete: x.complete && y.complete, provisional: x.provisional || y.provisional, persons: [...x.persons, ...y.persons], lines: [...named(x, 0), ...named(y, 1)],
    ipp: { total: S((r) => r.ipp.total), credits: S((r) => r.ipp.credits), result, municipalMissing: x.ipp.municipalMissing || y.ipp.municipalMissing }, burden: burden.sort((p, q) => q.amount - p.amount), totalBurden: total, grossIncome: gross,
    averageRate: gross > 0 ? ((total - indirect) / gross) * 100 : null, marginalRate: null, netDisposable: S((r) => r.netDisposable), alreadyPaid: S((r) => r.alreadyPaid), stillDue: S((r) => r.stillDue),
    waterfall: x.waterfall.map((s, i) => ({ ...s, value: r2(s.value + y.waterfall[i].value), ...(s.kind === "end" ? { label: result >= 0 ? "Supplément" : "Remboursement" } : {}) })), monthly: x.monthly.map((m, i) => ({ ...m, paid: r2(m.paid + y.monthly[i].paid), projected: r2(m.projected + y.monthly[i].projected) })),
    warnings: [...x.warnings.map((w) => ({ ...w, text: `${people[0]} : ${w.text}` })), ...y.warnings.map((w) => ({ ...w, text: `${people[1]} : ${w.text}` }))], params, toCheck: params.filter((p) => p.status !== "checked").length, missingParams: Array.from(new Set([...x.missingParams, ...y.missingParams])) };
}

export type Missing = MissingItem & { /** qui peut le remplir (null = l'un ou l'autre) */ owner: string | null };
export type CoupleTax = {
  legal: TaxMode | null; joint: { profile: TaxProfile; app: AppTaxData; result: TaxResult }; own: { id: string; name: string; profile: TaxProfile; app: AppTaxData; result: TaxResult }[]; separate: TaxResult; notes: Note[]; missing: Record<TaxMode, Missing[]>;
};
/** Les deux calculs du couple. `sides` : données des autres modules, telles que chacun les voit (sa part). */
export function coupleTax(shares: [TaxShare, TaxShare], sides: [SnapshotLike, SnapshotLike], params: TaxParam[], year: number): CoupleTax {
  const people: [string, string] = [shares[0].name, shares[1].name]; const app = sides.map((s, i) => buildAppData(s, shares[i].interest, params, year)) as [AppTaxData, AppTaxData];
  // Profil jamais rempli : la personne telle que son partenaire l'a décrite, sinon vide
  const base = shares.map((s, i) => { if (s.profile) return clone(s.profile); const other = shares[1 - i]; const p = initialProfile(app[i]).profile; const told = other.profile?.persons[1]; p.persons = [told ? clone(told) : emptyPerson(s.name)]; return p; }) as [TaxProfile, TaxProfile];
  base.forEach((p, i) => { fillSalary(p, 0, shares[i].salary ?? (shares[i].profile ? null : shares[1 - i].partnerSalary)); });
  const own = shares.map((s, i) => { const profile = withLinkedData(ownProfile(base[i], s.name), app[i]).profile; return { id: s.id, name: s.name, profile, app: app[i], result: computeTax(profile, params, year, app[i]) }; });
  const j = jointProfile(base[0], base[1], people); const all = joinApp(app[0], app[1], people);
  const paper = buildAppData({ ...sides[0], transactions: [], dividends: [], debts: [], entries: [], listedMarketValue: null, listedInvestedCapital: null }, joinInterest(shares[0], shares[1]), params, year); // exonération par titulaire, sur la liste commune
  Object.assign(all, { regulatedInterest: paper.regulatedInterest, regulatedInterestMissing: paper.regulatedInterestMissing, otherInterest: paper.otherInterest });
  const law = legalMode(base[0], base[1]); const joint: TaxProfile = { ...j.profile, marital: j.profile.marital === "married" || j.profile.marital === "legal_cohab" ? j.profile.marital : "legal_cohab" }; // simulation d'une déclaration commune
  const profile = withLinkedData(joint, all).profile;
  // Même personne à charge dans deux déclarations : le supplément ne vaut qu'une fois
  const twice = law.mode === "joint" ? [] : base[0].dependants.filter((x) => base[1].dependants.some((y) => sameDependant(x, y) && !(x.coParenting && y.coParenting))).map((x, i): Note => ({ key: `dep${i}`, label: `${x.label || "Enfant"} : à charge dans vos deux déclarations` }));
  // Ce qui manque : l'état civil est déjà dit une fois pour les deux (notes) ; le reste, à qui de droit
  const rest = (p: TaxProfile) => completeness(p).missing.filter((m) => m.key !== "marital" && m.key !== "statusChanged");
  const missing: CoupleTax["missing"] = {
    joint: rest(j.profile).map((m) => { const k = /\D(\d)$/.exec(m.key); return { ...m, owner: k ? shares[Number(k[1])].id : null }; }),
    separate: shares.flatMap((s, i) => rest({ ...base[i], persons: [{ ...base[i].persons[0], label: s.name }] }).map((m) => ({ ...m, key: `${m.key}~${i}`, label: `${m.label} (${s.name})`, owner: s.id }))),
  };
  return { legal: law.mode, joint: { profile, app: all, result: computeTax(profile, params, year, all) }, own, separate: addResults(own[0].result, own[1].result, people), notes: [...(law.note ? [law.note] : []), ...j.notes, ...twice], missing };
}

/** Ce que le plan du couple retient : le résultat prévu par la loi, et celui de chacun s'il y a deux déclarations. Incomplet
 *  tant qu'une réponse manque ou diffère : le plan n'en tient alors pas compte. */
export function completeTax(c: CoupleTax): { lines: never[]; result: number; totalBurden: number; complete: boolean; people?: Record<string, number> } {
  const r = c.legal === "joint" ? c.joint.result : c.separate;
  return { lines: [], result: r.ipp.result, totalBurden: r.totalBurden, complete: r.complete && c.legal != null && !c.notes.some((n) => !n.key.startsWith("ov")), ...(c.legal === "separate" ? { people: Object.fromEntries(c.own.map((o) => [o.id, o.result.ipp.result])) } : {}) };
}
