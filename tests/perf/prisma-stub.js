// Client Prisma factice (données de démonstration en mémoire) pour mesurer la navigation en CI sans base de données.
// Copié vers node_modules/.prisma/client/default.js uniquement par le job « perf » de la CI. Données fictives.
const entries = []; const balances = [];
const cats = [
  { id: "c1", group: "revenus", name: "Salaire", order: 0 }, { id: "c1b", group: "revenus", name: "Prime", order: 1 },
  { id: "c2", group: "fixes", name: "Loyer", order: 0, monthlyBudget: 900 }, { id: "c3", group: "fixes", name: "Carpayment", order: 1, monthlyBudget: 250 },
  { id: "c3b", group: "fixes", name: "Carinsurance", order: 2, monthlyBudget: 60 }, { id: "c3c", group: "fixes", name: "creche", order: 3, monthlyBudget: 400 },
  { id: "c4", group: "variables", name: "Courses", order: 0, monthlyBudget: 350 }, { id: "c5", group: "variables", name: "Carfuel", order: 1, monthlyBudget: 120 },
  { id: "c6", group: "variables", name: "Other expenses", order: 2, monthlyBudget: 100 }, { id: "c7", group: "variables", name: "mariage", order: 3 },
  { id: "c8", group: "variables", name: "Restaurants", order: 4, monthlyBudget: 150 }, { id: "c9", group: "variables", name: "Loisirs", order: 5 },
];
cats.forEach((c) => { c.softLimit = c.group === 'variables' ? c.monthlyBudget ?? null : null; c.softLimitOn = c.group === 'variables' && c.monthlyBudget != null; c.archivedBudget = c.group === 'fixes' ? c.monthlyBudget ?? null : null; });
let bal = 3000;
for (let i = 0; i < 18; i++) {
  const y = 2025 + Math.floor((6 + i) / 12), m = ((6 + i) % 12) + 1;
  const rows = [["revenus","Salaire",3100],["fixes","Loyer",900],["fixes","Carpayment",250],["fixes","Carinsurance",58],["fixes","creche",380],
    ["variables","Courses",300 + (i * 37) % 120],["variables","Carfuel",90 + (i * 13) % 40],["variables","Other expenses",40 + (i*17)%90],["variables","Restaurants",100 + (i*29)%110]];
  if (y === 2026 && m === 1) rows.push(["revenus","Prime",14000]);
  if (y === 2026 && m === 12) rows.push(["variables","Restaurants",260]);
  if (y === 2026 && m === 12) { rows.splice(0, 1); } // décembre : salaire pas encore saisi
  let net = 0;
  for (const [g, c, a] of rows) { entries.push({ id: `${y}${m}${c}${a}`, year: y, month: m, group: g, category: c, subCategory: "", amount: a, tags: [] }); net += g === "revenus" ? a : -a; }
  const end = bal + net;
  if (!(y === 2026 && m === 8)) balances.push({ year: y, month: m, startBalance: bal, endBalance: (y === 2026 && m === 12) ? null : end });
  bal = end;
}
const D = (s) => new Date(s + "T00:00:00Z");
const instruments = [
  { id: "i1", userId: "demo-user", name: "iShares Core S&P 500", ticker: "CSSPX.MI", isin: "IE00B5BMR087", type: "etf", currency: "EUR", priceSource: "market", priceFrequency: "live", ter: 0.07, assetClass: "equity", region: "États-Unis", sector: null, isPensionSavings: false, tobClass: "low", transactions: [], prices: [] },
  { id: "i2", userId: "demo-user", name: "Nvidia", ticker: "NVDA", isin: null, type: "share", currency: "USD", priceSource: "market", priceFrequency: "live", ter: null, assetClass: "equity", region: "États-Unis", sector: "Technologie", isPensionSavings: false, transactions: [], prices: [] },
  { id: "i3", userId: "demo-user", name: "Argenta Pensioenspaarfonds Defensive", ticker: null, isin: "BE0947853660", type: "pension_fund", currency: "EUR", priceSource: "manual", priceFrequency: "manual", ter: 1.25, assetClass: "mixed", region: "Monde", sector: null, isPensionSavings: true, transactions: [], prices: [] },
  { id: "i4", userId: "demo-user", name: "Assurance épargne-pension (branche 21)", ticker: null, isin: null, type: "pension_insurance", currency: "EUR", priceSource: "manual", priceFrequency: "manual", ter: null, assetClass: "bond", region: null, sector: null, isPensionSavings: true, transactions: [], prices: [] },
  { id: "i5", userId: "demo-user", name: "Acme Group", ticker: "ACME.BR", isin: "BE0000000001", type: "share", currency: "EUR", priceSource: "market", priceFrequency: "live", ter: null, assetClass: "equity", region: "Belgique", sector: "Industrie", isPensionSavings: false, isEmployer: true, lotMethod: "fifo", transactions: [], prices: [] },
];
const tx = [
  { id: "e1", date: D("2025-09-15"), ticker: "ACME.BR", label: "Acme Group", instrumentId: "i5", type: "achat", quantity: 40, unitPrice: 40, currency: "EUR", amount: 1600, fees: 0, tob: 0, otherTaxes: 0, acquisitionType: "plan_purchase", fmvAtAcquisition: 48, planName: "Acme Share Plan", employer: "Acme", lockUntil: D("2027-09-15"), taxableBenefit: 320, benefitTaxYear: 2025, payrollTaxWithheld: 150 },
  { id: "e2", date: D("2025-09-15"), ticker: "ACME.BR", label: "Acme Group", instrumentId: "i5", type: "achat", quantity: 20, unitPrice: 0, currency: "EUR", amount: 0, fees: 0, tob: 0, otherTaxes: 0, acquisitionType: "matching", fmvAtAcquisition: 48, planName: "Acme Share Plan", employer: "Acme", lockUntil: D("2027-09-15") },
  { id: "e3", date: D("2026-03-01"), ticker: "ACME.BR", label: "Acme Group", instrumentId: "i5", type: "achat", quantity: 30, unitPrice: 0, currency: "EUR", amount: 0, fees: 0, tob: 0, otherTaxes: 0, acquisitionType: "rsu_vest", fmvAtAcquisition: 50, grantDate: D("2024-03-01"), planName: "Acme RSU 2024", employer: "Acme" },
  { id: "e4", date: D("2027-01-10"), ticker: "ACME.BR", label: "Acme Group", instrumentId: "i5", type: "achat", quantity: 25, unitPrice: 0, currency: "EUR", amount: 0, fees: 0, tob: 0, otherTaxes: 0, acquisitionType: "rsu_vest", fmvAtAcquisition: null, grantDate: D("2025-01-10"), planName: "Acme RSU 2025", employer: "Acme" },
  { id: "t1", date: D("2025-07-10"), ticker: "CSSPX.MI", label: "iShares Core S&P 500", instrumentId: "i1", type: "achat", quantity: 5, unitPrice: 550, currency: "EUR", amount: 2750, fees: 7.5, tob: 3.3, otherTaxes: 0 },
  { id: "t2", date: D("2026-03-10"), ticker: "NVDA", label: "Nvidia", instrumentId: "i2", type: "achat", quantity: 10, unitPrice: 120, currency: "USD", amount: 1200, fees: 5, tob: 4.2, otherTaxes: 0 },
  { id: "t3", date: D("2025-11-15"), ticker: "PSF", label: "Argenta", instrumentId: "i3", type: "achat", quantity: 4, unitPrice: 250, currency: "EUR", amount: 1000, fees: 0, tob: 0, otherTaxes: 0 },
  { id: "t4", date: D("2026-10-15"), ticker: "PSF", label: "Argenta", instrumentId: "i3", type: "achat", quantity: 3.5, unitPrice: 260, currency: "EUR", amount: 910, fees: 0, tob: 0, otherTaxes: 0 },
  { id: "t5", date: D("2026-02-01"), ticker: "APS", label: "Assurance", instrumentId: "i4", type: "achat", quantity: 1, unitPrice: 300, currency: "EUR", amount: 300, fees: 0, tob: 0, otherTaxes: 0 },
];
const prices = [
  ...["2025-07-09","2025-07-31","2025-08-29","2025-09-30","2025-10-31","2025-11-28","2025-12-31","2026-01-30","2026-02-27","2026-03-09","2026-03-31","2026-04-30","2026-05-29","2026-06-30","2026-07-31","2026-08-31","2026-09-30","2026-10-14","2026-10-30","2026-11-30","2026-12-18"].map((d, k) => ({ instrumentId: "i1", date: D(d), price: 548 + k * 6, currency: "EUR", source: "market" })),
  ...["2025-11-14","2025-11-28","2025-12-31","2026-01-30","2026-02-27","2026-03-31","2026-06-30","2026-09-30","2026-10-14","2026-10-30","2026-11-30","2026-12-15"].map((d, k) => ({ instrumentId: "i3", date: D(d), price: 249 + k * 1.5, currency: "EUR", source: "manual" })),
  { instrumentId: "i4", date: D("2026-06-30"), price: 304.5, currency: "EUR", source: "statement" },
  ...["2025-09-15","2025-12-31","2026-03-01","2026-06-30","2026-09-30","2026-12-18"].map((d, k) => ({ instrumentId: "i5", date: D(d), price: [48, 51, 50, 55, 53, 57][k], currency: "EUR", source: "market" })),
];
const dividends = [{ id: "d1", userId: "demo-user", instrumentId: "i2", date: D("2026-09-20"), gross: 4, withholdingTax: 1.2, net: 2.8, currency: "USD", note: null }];
const taxParameter = require(require("path").join(process.cwd(), "tests/perf/tax-params.json")).map((p) => ({ id: p.key + p.incomeYear + p.region, ...p, checkedAt: p.checkedAt ? new Date(p.checkedAt) : null, effectiveFrom: null }));
const data = { category: cats, monthEntry: entries, monthBalance: balances, transaction: tx, instrument: instruments, priceHistory: prices, dividend: dividends, taxParameter,
  privateInvestment: [], debt: [{ id: 'dbt2', userId: 'demo-user', name: 'Prêt maison', type: 'house', startDate: D('2021-04-01'), amount: 200000, interestRatePct: 1.6, durationMonths: 300, monthlyPayment: 810, linkedCategoryId: null, notes: null, createdAt: D('2021-04-01'), prepayments: [] }, { id: 'dbt1', userId: 'demo-user', name: 'Crédit auto', type: 'car', startDate: D('2024-06-01'), amount: 15000, interestRatePct: 0, durationMonths: 60, monthlyPayment: 250, linkedCategoryId: 'c3', notes: null, createdAt: D('2024-06-01'), prepayments: [] }], bankAccount: [], goal: [{ id: 'g1', name: 'Apport immobilier', targetAmount: 60000, targetDate: D('2030-06-01') }, { id: 'g2', name: 'Indépendance financière', targetAmount: 500000, targetDate: D('2050-01-01') }],
  interestIncome: [{ id: 'n1', incomeYear: 2026, institution: 'Argenta', accountLabel: null, isRegulated: true, holder: 'Moi', grossInterest: 1180, withholdingTax: 24, createdAt: D('2026-12-01') }, { id: 'n2', incomeYear: 2026, institution: 'KBC', accountLabel: null, isRegulated: true, holder: 'Partenaire', grossInterest: 420, withholdingTax: 0, createdAt: D('2026-12-01') }], scenario: [], estateAsset: [{"id":"e1","kind":"insurance","label":"Assurance-vie branche 21 très longue appellation contractuelle","institution":"AG Insurance","linkedType":null,"linkedId":null,"valueEstimate":42000,"ownershipType":"full","ownershipPct":100,"coOwnersEnc":null,"contactEnc":"v1:UsIGI9H1H2RAIZJA:0kHHXC+UgCfL0xd1iyU/ug==:2KRF7gdcuP3nGbP1Bz76J9bT6Huw3yvQsTLISb1EZIpRugKi+V+UYQ==","documentLocationEnc":"v1:Mvj5QtgFq+fvGuJl:bscuF608ICVKFGXEfZi/fQ==:Kc342QD2dWLsviOaOTF7ljXT99lJ","notesEnc":null,"beneficiaries":[{"id":"b1","nameEnc":"v1:MtyiismVGrS2ybrE:SYK4DpV1WyCNg81JVleAcg==:PrzbxtY=","relationEnc":"v1:0mitwjxPSZLaKuho:b8y0b0CJyH4TwSAowfWetQ==:5TWUyXsnTBJG","sharePct":60,"rank":1},{"id":"b2","nameEnc":"v1:P+GXaDSaNeQOYG8T:DWEEzF1Kl3v2p6QGAoL26w==:BK0OdQ==","relationEnc":null,"sharePct":30,"rank":1}]},{"id":"e2","kind":"real_estate","label":"Maison familiale","institution":null,"linkedType":null,"linkedId":null,"valueEstimate":380000,"ownershipType":"joint","ownershipPct":50,"coOwnersEnc":"v1:2bAU50SGXMAHrc0C:+kVrzzp/dwY4C6ErmhpD1A==:UoTeyJM=","contactEnc":null,"documentLocationEnc":"v1:Loc3OwY/FOsj4TjU:jqpWCO1AahgK40RRxCvC8A==:txR2gmX1/PUzQjMb7t2dMxg26JE=","notesEnc":"v1:maUgN//cn0frfgJJ:di3CP6R4uEgfZbgSmalulA==:WsulQjTtjZL67EwFUKtDVIbShS8vUheJ0A==","beneficiaries":[]},{"id":"e3","kind":"pension","label":"Épargne-pension","institution":"Argenta","linkedType":null,"linkedId":null,"valueEstimate":9000,"ownershipType":"full","ownershipPct":100,"coOwnersEnc":null,"contactEnc":null,"documentLocationEnc":null,"notesEnc":null,"beneficiaries":[]},{"id":"e4","kind":"other","label":"Terrain en usufruit","institution":null,"linkedType":null,"linkedId":null,"valueEstimate":60000,"ownershipType":"usufruct","ownershipPct":100,"coOwnersEnc":null,"contactEnc":null,"documentLocationEnc":null,"notesEnc":null,"beneficiaries":[]},{"id":"e5","kind":"instruction","label":"Prévenir le notaire","institution":null,"linkedType":null,"linkedId":null,"valueEstimate":null,"ownershipType":"full","ownershipPct":100,"coOwnersEnc":null,"contactEnc":null,"documentLocationEnc":null,"notesEnc":"v1:3QmytqWUehZTvjqn:S84kvbX7B5ev7ytUByogtQ==:cI7Pv5a6PDb5G9Lm0uAr5Q==","beneficiaries":[]}], insightState: [], monthlyReview: [], sharingSetting: [], loginAttempt: [] };

const store = { taxProfile: [], taxCalculationRun: [], taxScenario: [], taxOpportunityState: [] };
const custom = {
  taxProfile: { findUnique: async (a) => store.taxProfile.find((r) => r.incomeYear === a.where.userId_incomeYear.incomeYear) ?? null,
    upsert: async (a) => { let r = store.taxProfile.find((x) => x.incomeYear === a.where.userId_incomeYear.incomeYear); if (r) Object.assign(r, a.update, { updatedAt: new Date() }); else { r = { id: "tp" + Date.now(), ...a.create, createdAt: new Date(), updatedAt: new Date() }; store.taxProfile.push(r); } return r; },
    deleteMany: async () => { store.taxProfile = []; return { count: 1 }; } },
  taxCalculationRun: { findFirst: async () => store.taxCalculationRun[store.taxCalculationRun.length - 1] ?? null, create: async (a) => { const r = { id: "run" + store.taxCalculationRun.length, ...a.data, createdAt: new Date() }; store.taxCalculationRun.push(r); return r; }, findMany: async () => [], deleteMany: async () => ({ count: 0 }) },
  taxScenario: { findMany: async () => store.taxScenario, count: async () => store.taxScenario.length, create: async (a) => { const r = { id: "sc" + store.taxScenario.length, ...a.data, createdAt: new Date() }; store.taxScenario.push(r); return r; }, deleteMany: async (a) => { store.taxScenario = store.taxScenario.filter((x) => x.id !== a.where.id); return { count: 1 }; } },
  taxOpportunityState: { findMany: async () => store.taxOpportunityState, upsert: async (a) => { store.taxOpportunityState.push({ ...a.create }); return a.create; }, deleteMany: async () => ({ count: 0 }) },
};

// ── Flux / objectifs / salaire (stub7)
const G = { goal: [
  { id: "g1", userId: "demo-user", name: "Mariage", targetAmount: 15000, targetDate: D("2027-09-01"), type: "project", targetMode: "fixed", reserveMonths: null, period: "Été 2027", priority: 1, fundingSource: "reste-libre", currentMode: "auto", currentAmount: null, monthlyPlanned: 600, expectedReturnPct: null, status: "funding", linkedCategory: null, debtId: null, closedAt: null, closingSummary: null, archived: false, createdAt: D("2026-03-01") },
  { id: "g2", userId: "demo-user", name: "Fonds d'urgence", targetAmount: 0, targetDate: D("2027-06-01"), type: "reserve", targetMode: "calculated", reserveMonths: 3, period: null, priority: 2, fundingSource: "compte", currentMode: "auto", currentAmount: null, monthlyPlanned: 200, expectedReturnPct: null, status: "funding", linkedCategory: null, debtId: null, closedAt: null, closingSummary: null, archived: false, createdAt: D("2026-03-02") },
], goalLine: [{ id: "l1", goalId: "g1", name: "Salle", budget: 5000, order: 0 }, { id: "l2", goalId: "g1", name: "Traiteur", budget: 6000, order: 1 }],
  goalContribution: [{ id: "c1", goalId: "g1", year: 2026, month: 9, amount: 3000, source: "manual", createdAt: D("2026-09-30") }, { id: "c2", goalId: "g1", year: 2026, month: 10, amount: 1800, source: "plan", createdAt: D("2026-10-31") }],
  monthFlow: [], salaryLedger: [],
  dayEntry: [], plannedItem: [],
  fixedCost: [
    { id: "fc1", userId: "demo-user", name: "Loyer", category: "Loyer", amount: 900, dayOfMonth: 5, frequency: "monthly", startYear: 2026, startMonth: 1, endDate: null, debtId: null, autoPaid: false, provision: false, overrides: null, confirmed: true, archived: false },
    { id: "fc2", userId: "demo-user", name: "Internet", category: "Internet", amount: 45, dayOfMonth: 27, frequency: "monthly", startYear: 2026, startMonth: 1, endDate: null, debtId: null, autoPaid: false, provision: false, overrides: null, confirmed: true, archived: false },
    { id: "fc3", userId: "demo-user", name: "Assurance auto", category: "Assurance", amount: 480, dayOfMonth: 15, frequency: "yearly", startYear: 2026, startMonth: 12, endDate: null, debtId: null, autoPaid: false, provision: true, overrides: null, confirmed: true, archived: false },
  ] };
let seq = 100;
const match = (r, w) => !w || Object.entries(w).every(([k, v]) => v && typeof v === "object" && !(v instanceof Date) ? ("notIn" in v ? !v.notIn.includes(r[k]) : "not" in v ? r[k] !== v.not : true) : r[k] === v);
const withInc = (g, inc) => !inc ? g : { ...g, ...(inc.lines ? { lines: G.goalLine.filter((l) => l.goalId === g.id).sort((a, b) => a.order - b.order) } : {}), ...(inc.contributions ? { contributions: G.goalContribution.filter((c) => c.goalId === g.id) } : {}) };
const simple = (name) => ({
  findMany: async (a = {}) => G[name].filter((r) => match(r, a.where)).map((r) => withInc(r, a.include)),
  findFirst: async (a = {}) => G[name].find((r) => match(r, a.where)) ?? null,
  findUnique: async (a) => { const w = a.where; const k = Object.keys(w)[0]; const r = typeof w[k] === "object" ? G[name].find((x) => Object.entries(w[k]).every(([kk, vv]) => x[kk] === vv)) : G[name].find((x) => x[k] === w[k]); return r ? withInc(r, a.include) : null; },
  create: async (a) => { const { lines, ...d } = a.data; const r = { id: name[0] + (seq++), createdAt: new Date(), updatedAt: new Date(), ...(name === "goal" ? { archived: false, status: "preparation", type: "project", targetMode: "fixed", currentMode: "auto", priority: 3 } : {}), ...d }; G[name].push(r);
    if (lines?.create) lines.create.forEach((l) => G.goalLine.push({ id: "l" + (seq++), goalId: r.id, ...l })); return withInc(r, a.include); },
  update: async (a) => { const r = G[name].find((x) => x.id === a.where.id); Object.assign(r, a.data); return r; },
  upsert: async (a) => { const w = Object.values(a.where)[0]; let r = G[name].find((x) => Object.entries(w).every(([k, v]) => x[k] === v)); if (r) Object.assign(r, a.update, { updatedAt: new Date() }); else { r = { id: name[0] + (seq++), ...a.create, updatedAt: new Date() }; G[name].push(r); } return r; },
  delete: async (a) => { const i = G[name].findIndex((x) => x.id === a.where.id); if (i >= 0) G[name].splice(i, 1); return {}; },
  deleteMany: async (a = {}) => { let c = 0; for (let i = G[name].length - 1; i >= 0; i--) if (match(G[name][i], a.where)) { G[name].splice(i, 1); c++; } return { count: c }; },
});
for (const n of Object.keys(G)) custom[n] = simple(n);
G.monthEntry = data.monthEntry; G.monthBalance = data.monthBalance ?? (data.monthBalance = []);
for (const n of ["monthEntry", "monthBalance"]) { const base = simple(n); custom[n] = { ...base,
  findMany: async (a = {}) => G[n].filter((r) => match(r, a.where)),
  updateMany: async (a) => { let c = 0; G[n].forEach((e) => { if (match(e, a.where)) { Object.assign(e, a.data); c++; } }); return { count: c }; },
  create: async (a) => { const r = { id: n[0] + (seq++), createdAt: new Date(), updatedAt: new Date(), tags: [], ...a.data }; G[n].push(r); return r; } }; }
const model = (name) => new Proxy({}, { get: (_, op) => op === "then" ? undefined : (custom[name] && custom[name][op]) ? custom[name][op] : async (args) => (name === "monthlyReview" && (op === "upsert" || op === "create")) ? (data.monthlyReview = [{ id: "r1", version: 1, createdAt: new Date(), updatedAt: new Date(), ...(args.create ?? args.data) }], data.monthlyReview[0]) : (op === "findMany" ? (data[name] ?? []) : op === "findUnique" || op === "findFirst" ? (name === "user" ? { preferences: { employerPlans: [{ id: "p1", name: "Acme Share Plan", employer: "Acme", administrator: "PlanAdmin SA", nextWindow: "2027-01-05", matchingRatioPct: 50, notes: "Lots non acquis perdus en cas de départ volontaire." }] } } : null) : op === "count" ? 0 : {}) });
class PrismaClient { constructor() { const self = new Proxy({}, { get: (_, p) => (p === "then" ? undefined : p === "$transaction" ? async (f) => (typeof f === "function" ? f(self) : Promise.all(f)) : p === "$extends" ? () => self : model(p)) }); return self; } }
module.exports = { PrismaClient, Prisma: {} };
