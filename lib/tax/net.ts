// Du brut au net : ce que l'employeur retient sur un mois de salaire, un 13e mois ou un double pécule, puis sur l'année. Pur, testé
// (tests/tax-net.test.ts). Aucun taux ici : tout vient des paramètres (prisma/data/07_salary_parameters.sql).
//  ONSS        = brut × taux − bonus à l'emploi social (bas salaires)
//  Précompte   = [barème((imposable × 12) − frais forfaitaires) − réductions] / 12 − bonus à l'emploi fiscal   (annexe III, n° 26 à 46)
//  13e, pécule = imposable × un taux fixe, choisi d'après le salaire annuel imposable normal                  (annexe III, n° 53 à 55)
//  CSSS        = tranches du brut mensuel, selon l'imposition individuelle ou commune                         (instructions ONSS)
// Arrondi au cent à chaque étape (annexe III, n° 12). Paramètre absent : l'étape est signalée, jamais devinée.
import { formatNumber as F } from "@/lib/format";
import { r2 } from "@/lib/num";
import type { TaxParam } from "@/lib/tax/params";
import type { TaxProfile } from "@/lib/tax/profile";
import type { PaySetup, SalaryLine } from "@/lib/tax/salarySchema";
import { scale } from "@/lib/tax/scale";

export type Household = { joint: boolean; spouseIncome: boolean; children: number; singleParent: boolean; disabled: boolean };
export type PayKind = "salaire" | "treizieme" | "pecule";
/** Une étape du calcul, avec les paramètres lus : montant signé, ou total intermédiaire. */
export type PayStep = { label: string; value: number; total?: boolean; rule?: string; params: TaxParam[] };
export type Pay = {
  kind: PayKind; month: number; gross: number; benefits: number; onss: number; bonusA: number; bonusB: number; taxable: number; withholding: number; csss: number; net: number;
  /** taux fixe appliqué (13e mois, pécule) */ rate?: number; steps: PayStep[]; notes: string[]; /** montants repris d'une fiche de paie */ real: boolean;
};

type Dated = { p: TaxParam; from: number }[];
/** Paramètres connus par année et par clé, rangés par mois de départ (une seule fois par liste reçue). */
const INDEX = new WeakMap<TaxParam[], Map<string, Dated>>();
function indexOf(params: TaxParam[]): Map<string, Dated> {
  const had = INDEX.get(params); if (had) return had; const m = new Map<string, Dated>();
  for (const p of params) { if (p.value == null) continue; const [key, from] = p.key.split("#"); const k = `${p.incomeYear}|${key}`; const xs = m.get(k); const x = { p, from: Number(from ?? 1) }; if (xs) xs.push(x); else m.set(k, [x]); }
  m.forEach((xs) => xs.sort((a, b) => a.from - b.from)); INDEX.set(params, m); return m;
}
/** Lecture datée : « cle#09 » remplace « cle » à partir de septembre. */
class Reader {
  used: TaxParam[] = []; missing = new Set<string>(); notes = new Set<string>();
  private index: Map<string, Dated>;
  constructor(params: TaxParam[], private year: number, private month: number) { this.index = indexOf(params); }
  private find(key: string) {
    const xs = this.index.get(`${this.year}|${key}`) ?? [];
    return { now: xs.filter((x) => x.from <= this.month).pop()?.p ?? null, next: xs[0]?.p ?? null };
  }
  /** null : inconnu cette année-là (retenu dans `missing`, sauf si facultatif). */
  get(key: string, optional = false): number | null { const { now } = this.find(key); if (!now) { if (!optional) this.missing.add(key); return null; } if (!this.used.includes(now)) this.used.push(now); return now.value; }
  /** Comme `get` ; avant la première date connue de l'année, prend celle-là et le dit. */
  soon(key: string, note: string): number | null { const { now, next } = this.find(key); const p = now ?? next; if (!p) return null; if (!now) this.notes.add(note); if (!this.used.includes(p)) this.used.push(p); return p.value; }
  take() { const u = this.used; this.used = []; return u; }
}
const all = (xs: (number | null)[]): xs is number[] => xs.every((x) => x != null);
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** Situation familiale du précompte, d'après le profil fiscal et ce que « Votre salaire » précise (partenaire, enfants). */
export function householdOf(p: TaxProfile, person: number, pay?: Pick<PaySetup, "spouse" | "children"> | null): Household {
  const joint = p.marital === "married" || p.marital === "legal_cohab"; const other = p.persons[person === 0 ? 1 : 0];
  const earns = !!other && ((other.employee?.grossTaxable ?? 0) > 0 || (other.selfEmployed?.netProfit ?? 0) > 0);
  const children = p.dependants.filter((d) => d.kind === "child").reduce((a, d) => a + (d.disabled ? 2 : 1), 0);
  // À deux : un seul reçoit la réduction pour enfants (sans précision, la première personne de la fiche)
  const mine = !joint || (pay?.children ?? person === 0);
  return { joint, spouseIncome: earns || pay?.spouse !== "none", children: mine ? children : 0, singleParent: !joint && !!p.singleParent && children > 0, disabled: !!p.persons[person]?.disabled };
}

function socialBonus(R: Reader, gross: number): { a: number; b: number } {
  const part = (v: "a" | "b") => {
    const k = ["from", "to", "max", "coef"].map((x) => R.soon(`workbonus.social.${v}.${x}`, "Bonus à l'emploi : avant avril, montants d'avril")); if (!all(k)) return null;
    const [from, to, max, coef] = k; return gross <= from ? max : gross >= to ? 0 : r2(Math.max(0, max - coef * (gross - from)));
  };
  const a = part("a"), b = part("b"); if (a == null || b == null) R.notes.add("Bonus à l'emploi de l'année pas encore publié : non compté (bas salaires)");
  return { a: a ?? 0, b: b ?? 0 };
}
/** Réductions annuelles pour la famille. */
function familyReduction(R: Reader, h: Household): number {
  let v = 0; const miss = (what: string) => R.notes.add(`${what} : réduction de l'année pas encore connue, non comptée`);
  if (h.children > 0) { const x = R.get(`pp.child${Math.min(h.children, 8)}`, true); const more = h.children > 8 ? R.get("pp.child_extra", true) : 0; if (x == null || more == null) miss("Enfants à charge"); else v += x + (h.children - 8 > 0 ? (h.children - 8) * more : 0); }
  if (h.singleParent) { const x = R.get("pp.single_parent", true); if (x == null) miss("Parent isolé"); else v += x; }
  if (h.disabled) { const x = R.get("pp.disabled", true); if (x == null) miss("Handicap"); else v += x; }
  return v;
}
function specialContribution(R: Reader, gross: number, h: Household): number | null {
  const L = [1, 2, 3, 4, 5].map((i) => R.get(`csss.limit${i}`)), single = [1, 2, 3, 4].map((i) => R.get(`csss.single.rate${i}`)), joint = [1, 2].map((i) => R.get(`csss.joint.rate${i}`));
  const max = R.get(h.joint && h.spouseIncome ? "csss.joint.max" : "csss.single.max"); if (!all(L) || !all(single) || !all(joint) || max == null) return null;
  const v = h.joint ? scale(gross, [L[0], L[1]], [0, joint[0], joint[1]])! : scale(gross, L, [0, ...single, 0])!;
  const min = h.joint && h.spouseIncome ? R.get("csss.joint.min") : 0, from = h.joint && h.spouseIncome ? R.get("csss.joint.min_from") : Infinity; if (min == null || from == null) return null;
  return r2(Math.min(Math.max(v, gross >= from ? min : 0), max));
}

export type Given = { onss?: number | null; withholding?: number | null; csss?: number | null; net?: number | null };
export type PayResult = { ok: true; pay: Pay } | { ok: false; missing: string[] };
/** Un mois normal. `given` : montants d'une fiche de paie, ils remplacent le calcul. */
export function monthPay(gross: number, benefits: number, month: number, h: Household, params: TaxParam[], year: number, given: Given = {}): PayResult {
  const R = new Reader(params, year, month); const steps: PayStep[] = [{ label: "Brut", value: gross, total: true, params: [] }];
  const rate = R.get("ssc.employee.rate"); const onssFull = r2(gross * (rate ?? 0) / 100); if (given.onss == null) steps.push({ label: "ONSS", value: -onssFull, rule: `${F(rate ?? 0)} % du brut`, params: R.take() });
  const full = socialBonus(R, gross), a = Math.min(full.a, onssFull), bonus = { a, b: r2(Math.min(full.b, onssFull - a)) }; const room = r2(bonus.a + bonus.b); /* jamais plus que l'ONSS due */ const onss = given.onss ?? r2(onssFull - room);
  if (given.onss != null) { R.take(); steps.push({ label: "ONSS", value: -given.onss, rule: "Fiche de paie", params: [] }); }
  else if (room > 0) steps.push({ label: "Bonus à l'emploi", value: r2(room), rule: `Volet A ${F(bonus.a)} € + volet B ${F(bonus.b)} €`, params: R.take() }); else R.take();
  if (benefits > 0) steps.push({ label: "Avantages de toute nature", value: benefits, rule: "Imposés, sans être versés", params: [] });
  const taxable = r2(gross - onss + benefits); steps.push({ label: "Imposable", value: taxable, total: true, params: [] });

  // Précompte : annuel, puis divisé par 12
  let withholding: number;
  const year12 = r2(taxable * 12), cRate = R.get("pp.profcosts.rate"), cMax = R.get("pp.profcosts.max"), costs = cRate == null || cMax == null ? 0 : r2(Math.min(year12 * cRate / 100, cMax)), base = r2(year12 - costs); const costParams = R.take();
  const br = [1, 2, 3].map((i) => R.get(`pp.bracket${i}.upper`)), rt = [1, 2, 3, 4].map((i) => R.get(`pp.rate${i}`)); const scaleParams = R.take(); const tax = (x: number) => r2(scale(x, br, rt) ?? 0);
  const one = R.get("pp.base_reduction"); const baseParams = R.take();
  let gross12: number, reduction = one ?? 0;
  if (h.joint && !h.spouseIncome) { // un seul revenu : une part est attribuée au conjoint, la quotité exemptée compte double
    const q = R.get("pp.quotient.rate"), qm = R.get("pp.quotient.max"); const part = q == null || qm == null ? 0 : r2(Math.min(base * q / 100, qm)); gross12 = r2(tax(part) + tax(r2(base - part))); reduction = r2(reduction * 2); baseParams.push(...R.take());
  } else gross12 = tax(base);
  const family = familyReduction(R, h); const familyParams = R.take();
  const ra = room > 0 ? R.get("pp.workbonus.a", true) : null, rb = room > 0 ? R.get("pp.workbonus.b", true) : null; const fiscal = r2((ra ?? 0) * bonus.a / 100) + r2((rb ?? 0) * bonus.b / 100); const fiscalParams = R.take();
  const computed = r2(Math.max(0, r2(Math.max(0, gross12 - reduction - family) / 12) - fiscal));
  if (given.withholding != null) { withholding = given.withholding; steps.push({ label: "Précompte professionnel", value: -withholding, rule: "Fiche de paie", params: [] }); }
  else {
    withholding = computed;
    steps.push({ label: "Base sur un an", value: base, total: true, rule: `${F(year12)} € − frais forfaitaires ${F(costs)} €`, params: costParams }, { label: "Barème", value: -r2(gross12 / 12), rule: `${F(gross12)} € par an`, params: scaleParams },
      { label: h.joint && !h.spouseIncome ? "Quotité exemptée, pour deux" : "Quotité exemptée", value: r2(reduction / 12), rule: `${F(reduction)} € par an`, params: baseParams });
    if (family > 0) steps.push({ label: "Famille", value: r2(family / 12), rule: `${F(family)} € par an`, params: familyParams });
    if (fiscal > 0) steps.push({ label: "Bonus à l'emploi fiscal", value: r2(fiscal), rule: `${F(ra ?? 0)} % du volet A + ${F(rb ?? 0)} % du volet B`, params: fiscalParams });
    steps.push({ label: "Précompte professionnel", value: -withholding, total: true, params: [] });
  }
  const c = given.csss != null ? null : specialContribution(R, gross, h); const csss = given.csss ?? c ?? 0; if (csss > 0) steps.push({ label: "Cotisation spéciale", value: -csss, rule: given.csss != null ? "Fiche de paie" : undefined, params: given.csss != null ? (R.take(), []) : R.take() });
  if (R.missing.size && !(given.onss != null && given.withholding != null)) return { ok: false, missing: Array.from(R.missing) };
  const net = given.net ?? r2(gross - onss - withholding - csss); steps.push({ label: "Net", value: net, total: true, params: [] });
  return { ok: true, pay: { kind: "salaire", month, gross, benefits, onss, bonusA: given.onss == null ? bonus.a : 0, bonusB: given.onss == null ? bonus.b : 0, taxable, withholding, csss, net, steps, notes: Array.from(R.notes), real: given.onss != null && given.withholding != null } };
}

/** 13e mois ou double pécule : taux fixe d'après le salaire annuel imposable normal (`normal` : 12 × l'imposable du mois). */
export function extraPay(kind: "treizieme" | "pecule", amount: { monthGross: number; pct?: number } | { gross: number }, month: number, normal: number, h: Household, params: TaxParam[], year: number, given: Given = {}): PayResult {
  const R = new Reader(params, year, month); const rate = R.get("ssc.employee.rate"); let gross: number, sscBase: number, how: string;
  if (kind === "pecule") {
    const pct = R.get("pay.holiday.pct"), part = R.get("pay.holiday.ssc_pct"); gross = "gross" in amount ? amount.gross : r2(amount.monthGross * (pct ?? 0) / 100); sscBase = pct ? gross * (part ?? 0) / pct : 0; how = `${F(rate ?? 0)} % de ${part}/${pct} du pécule`;
  } else { gross = "gross" in amount ? amount.gross : r2(amount.monthGross * (amount.pct ?? 100) / 100); sscBase = gross; how = `${F(rate ?? 0)} % du brut`; }
  const steps: PayStep[] = [{ label: "Brut", value: gross, total: true, rule: kind === "pecule" && !("gross" in amount) ? "Part du brut mensuel" : undefined, params: [] }];
  const onss = given.onss ?? r2(sscBase * (rate ?? 0) / 100); steps.push({ label: "ONSS", value: -onss, rule: given.onss != null ? "Fiche de paie" : how, params: given.onss != null ? (R.take(), []) : R.take() });
  const taxable = r2(gross - onss); steps.push({ label: "Imposable", value: taxable, total: true, params: [] });
  const n = (i: number) => String(i).padStart(2, "0"); const ups = Array.from({ length: 10 }, (_, i) => R.get(`pp.exc.upper${n(i + 1)}`)); R.take();
  let pct: number | null = null, withholding = given.withholding ?? 0;
  if (all(ups)) {
    const k = ups.findIndex((u) => normal <= u); const at = k < 0 ? 10 : k; if (at < 10) R.get(`pp.exc.upper${n(at + 1)}`); pct = R.get(`pp.exc.${kind === "pecule" ? "holiday" : "bonus"}${n(at + 1)}`);
    if (given.withholding == null && pct != null) {
      let base = taxable, off = 0; const c = h.children;
      if (c > 0) {
        const lim = R.get(`pp.exc.child${Math.min(c, 5)}.exempt`, true), red = R.get(`pp.exc.child${Math.min(c, 5)}.pct`, true), upto = R.get(`pp.exc.child${Math.min(c, 5)}.upto`, true);
        if (lim == null || red == null || upto == null) R.notes.add("Enfants à charge : réduction sur les primes pas encore connue, non comptée");
        else { base = Math.max(0, taxable - Math.max(0, lim - normal)); if (c <= 5 && normal <= upto) off = red; }
      }
      withholding = r2(r2(base * pct / 100) * (1 - off / 100));
      steps.push({ label: "Précompte professionnel", value: -withholding, rule: `${F(pct)} % : taux fixe pour un salaire annuel imposable de ${F(normal, 0)} €${off ? `, réduit de ${off} % pour les enfants` : ""}`, params: R.take() });
    }
  }
  if (given.withholding != null) { R.take(); steps.push({ label: "Précompte professionnel", value: -withholding, rule: "Fiche de paie", params: [] }); }
  if (R.missing.size && !(given.onss != null && given.withholding != null)) return { ok: false, missing: Array.from(R.missing) };
  const csss = given.csss ?? 0; if (csss > 0) steps.push({ label: "Cotisation spéciale", value: -csss, rule: "Fiche de paie", params: [] });
  const net = given.net ?? r2(gross - onss - withholding - csss); steps.push({ label: "Net", value: net, total: true, params: [] });
  return { ok: true, pay: { kind, month, gross, benefits: 0, onss, bonusA: 0, bonusB: 0, taxable, withholding, csss, net, rate: pct ?? undefined, steps, notes: Array.from(R.notes), real: given.onss != null && given.withholding != null } };
}

export type PayRow = { kind: PayKind; /** mois comptés */ count: number; /** dont repris d'une fiche de paie */ real: number; gross: number; benefits: number; onss: number; csss: number; taxable: number; withholding: number; net: number; /** chaque mois, pour le détail */ pays: Pay[] };
export type PayYear = { rows: PayRow[]; total: Omit<PayRow, "kind" | "pays">; bonusA: number; bonusB: number; notes: string[] };
const KINDS: PayKind[] = ["salaire", "treizieme", "pecule"];
/** L'année entière : les mois saisis (fiche de paie, brut du mois), le reste d'après « Votre salaire ». null : pas de brut connu. */
export function yearPay(lines: SalaryLine[], setup: PaySetup | null | undefined, h: Household, params: TaxParam[], year: number, person: number): { ok: true; year: PayYear } | { ok: false; missing: string[] } | null {
  if (!setup || setup.gross == null) return null; const mine = lines.filter((l) => l.person === person); const pays: Pay[] = []; const missing = new Set<string>();
  const keep = (r: PayResult) => { if (r.ok) pays.push(r.pay); else r.missing.forEach((m) => missing.add(m)); };
  const given = (l?: SalaryLine): Given => (l?.payslip ? { onss: l.payslip.onss, withholding: l.payslip.withholding, csss: l.payslip.csss } : {});
  for (let m = 1; m <= 12; m++) { const l = mine.find((x) => x.month === m && x.kind === "normal" && x.gross != null); keep(monthPay(l?.gross ?? setup.gross, l?.payslip?.benefitsInKind ?? l?.benefitsInKind ?? setup.benefits ?? 0, m, h, params, year, given(l))); }
  const normal = pays.length ? r2(pays.reduce((a, p) => a + p.taxable, 0)) : 0; // 12 mois de salaire imposable
  const special = (kind: "treizieme" | "pecule", month: number, on: boolean) => {
    const own = mine.filter((l) => l.kind === kind && l.gross != null); own.forEach((l) => keep(extraPay(kind, { gross: l.gross! }, l.month, normal, h, params, year, given(l))));
    if (!own.length && on) keep(extraPay(kind, { monthGross: setup.gross!, pct: kind === "treizieme" ? setup.thirteenth ?? 100 : undefined }, month, normal, h, params, year));
  };
  special("treizieme", 12, setup.thirteenth != null && setup.thirteenth > 0); special("pecule", 5, setup.holiday === true);
  if (missing.size) return { ok: false, missing: Array.from(missing) };
  // Autres mois particuliers saisis (prime, arriérés) : hors de ce calcul, ils ont leurs propres règles
  const other = mine.filter((l) => l.kind !== "normal" && l.kind !== "treizieme" && l.kind !== "pecule" && l.gross != null).map((l) => MONTHS[l.month - 1]);
  const S = (xs: Pay[], f: (p: Pay) => number) => r2(xs.reduce((a, p) => a + f(p), 0));
  const sums = (xs: Pay[]) => ({ count: xs.length, real: xs.filter((p) => p.real).length, gross: S(xs, (p) => p.gross), benefits: S(xs, (p) => p.benefits), onss: S(xs, (p) => p.onss), csss: S(xs, (p) => p.csss), taxable: S(xs, (p) => p.taxable), withholding: S(xs, (p) => p.withholding), net: S(xs, (p) => p.net) });
  const rows = KINDS.flatMap((kind) => { const xs = pays.filter((p) => p.kind === kind); return xs.length ? [{ kind, ...sums(xs), pays: xs }] : []; });
  return { ok: true, year: { rows, total: sums(pays), bonusA: S(pays, (p) => p.bonusA), bonusB: S(pays, (p) => p.bonusB), notes: Array.from(new Set([...pays.flatMap((p) => p.notes), ...(other.length ? [`Mois particulier non compté ici : ${other.join(", ")}`] : [])])) } };
}

/** Impôt réellement dû sur chaque partie du salaire (part de l'imposable) face à ce qui a été retenu : d'où vient le remboursement.
 *  `due` : impôt de la personne sur ses revenus professionnels. */
export function settle(y: PayYear, due: number): { kind: PayKind; withheld: number; due: number; gap: number }[] {
  const t = y.total.taxable; if (t <= 0) return []; let left = r2(due);
  return y.rows.map((r, i) => { const d = i === y.rows.length - 1 ? left : r2(due * r.taxable / t); left = r2(left - d); return { kind: r.kind, withheld: r.withholding, due: d, gap: r2(r.withholding - d) }; });
}
