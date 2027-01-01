// Opportunités fiscales : moteur à règles explicables. Uniquement des optimisations légales et
// courantes ; chaque économie est CALCULÉE avec le moteur (scénario « avec » − « sans »), jamais
// un montant générique. Une règle dont un paramètre manque n'affiche pas de montant.
import { formatEur } from "@/lib/format";
import { computeTax, type AppTaxData, type TaxResult } from "@/lib/tax/engine";
import { pensionOf } from "@/lib/tax/engine/core";
import type { TaxParam } from "@/lib/tax/params";
import type { TaxProfile } from "@/lib/tax/profile";
const E = (v: number) => formatEur(v, 0);

export type OppStatus = "available" | "partial" | "used" | "na";
export type Opportunity = {
  key: string; title: string; description: string;
  saving: number | null;            // économie d'impôt estimée (€)
  netEffect: string | null;         // effet net après coûts / blocage, en clair
  conditions: string[]; deadline: string | null; status: OppStatus;
  feasibility: number;              // 0..1 (facilité de mise en œuvre)
  link: { href: string; label: string } | null;
  simulate?: Partial<{ pensionExtra: number; donationExtra: number; ltsExtra: number }>;
  discussion?: boolean;             // sujet à discuter (pas de montant garanti)
};

const getV = (params: TaxParam[], key: string, year: number) => params.find((p) => p.key === key && p.incomeYear === year && (p.region ?? "") === "")?.value ?? null;
const getVR = (params: TaxParam[], key: string, year: number, region: string) => params.find((p) => p.key === key && p.incomeYear === year && (p.region ?? "") === region)?.value ?? null;
const clone = (p: TaxProfile): TaxProfile => JSON.parse(JSON.stringify(p));
const result = (r: TaxResult) => r.ipp.total;

export function findOpportunities(profile: TaxProfile, params: TaxParam[], year: number, app: AppTaxData, base: TaxResult, today = new Date()): Opportunity[] {
  const out: Opportunity[] = [];
  const dec31 = `31/12/${year}`;
  const before = result(base);
  const sim = (mut: (p: TaxProfile) => void, a: AppTaxData = app) => { const c = clone(profile); mut(c); return before - result(computeTax(c, params, year, a, { skipMarginal: true })); };
  const yearOver = today.getFullYear() > year;

  // 1. Épargne-pension : marge restante et comparaison des deux régimes
  profile.persons.forEach((person, i) => {
    const paid = person.deductions.pensionSavings ?? pensionOf(app, i) ?? 0;
    const c30 = getV(params, "pension.ceiling_30", year), c25 = getV(params, "pension.ceiling_25", year);
    if (c30 == null || c25 == null) return;
    const regime = person.deductions.pensionRegime ?? "30";
    const ceiling = regime === "25" ? c25 : c30;
    const room = Math.max(ceiling - paid, 0);
    const who = profile.persons.length > 1 ? ` (${person.label})` : "";
    const age = person.birthYear ? year - person.birthYear : null;
    if (age != null && age >= 65) return;
    const saving = room > 0 ? sim((p) => { p.persons[i].deductions.pensionSavings = paid + room; p.persons[i].deductions.pensionRegime = regime; }) : 0;
    const adv = getV(params, "pension.advance_tax_rate", year);
    // comparaison des régimes pour ce profil
    const s30 = sim((p) => { p.persons[i].deductions.pensionSavings = c30; p.persons[i].deductions.pensionRegime = "30"; });
    const s25 = sim((p) => { p.persons[i].deductions.pensionSavings = c25; p.persons[i].deductions.pensionRegime = "25"; });
    out.push({
      key: `pension${i}`, title: `Épargne-pension${who}`,
      description: room > 0 ? `Il reste ${E(room)} de marge dans le régime ${regime} % pour ${year}.` : `Plafond du régime ${regime} % atteint pour ${year}.`,
      saving: room > 0 ? Math.round(saving) : 0,
      netEffect: adv != null && room > 0 ? `Moins la taxe anticipative de ${adv} % prélevée vers 60 ans (≈ ${E(room * adv / 100)} sur ces versements). Argent bloqué jusqu'à la pension.` : null,
      conditions: [
        `Régime 30 % (max ${E(c30)}) : réduction ≈ ${E(s30)} ; régime 25 % (max ${E(c25)}) : ≈ ${E(s25)}. ${s25 > s30 ? "Le régime 25 % rapporte plus si vous versez plus de " + E(c30) + "." : "Le régime 30 % suffit si vous ne versez pas davantage."}`,
        "Le choix du régime se fait auprès de votre banque ou assureur, pour toute l'année.",
        "Retrait anticipé fortement taxé ; contrat souscrit avant 65 ans.",
      ],
      deadline: dec31, status: room <= 0 ? "used" : paid > 0 ? "partial" : "available", feasibility: yearOver ? 0 : 0.9,
      link: { href: "/patrimoine/epargne-pension", label: "Épargne-pension" }, simulate: { pensionExtra: room },
    });
  });

  // 2. Épargne à long terme (corbeille)
  profile.persons.forEach((person, i) => {
    const lmax = getV(params, "lts.max", year); if (lmax == null) return;
    const used = (person.deductions.longTermSavings ?? 0) + (person.deductions.groupInsuranceOwn ?? 0);
    // Flandre : année du régime intégré (paramètre, vlaanderen.be).
    // TODO paramètre : source officielle à trouver pour Bruxelles et la Wallonie (2016 conservé).
    const oldRegimeBefore = profile.region === "VL" ? getVR(params, "vl.woonbonus.integrated_from_year", year, "VL") : 2016;
    const hasOldMortgage = oldRegimeBefore != null && profile.mortgages.some((m) => (m.contractYear ?? 9999) < oldRegimeBefore);
    const room = Math.max(lmax - used, 0);
    if (room <= 0 && used === 0) return;
    const saving = room > 0 ? sim((p) => { p.persons[i].deductions.longTermSavings = (person.deductions.longTermSavings ?? 0) + room; }) : 0;
    out.push({
      key: `lts${i}`, title: `Épargne à long terme${profile.persons.length > 1 ? ` (${person.label})` : ""}`,
      description: room > 0 ? `Marge de ${E(room)} dans la corbeille épargne à long terme (assurance-vie branche 21 ou 23).` : "Corbeille épargne à long terme remplie.",
      saving: Math.round(saving), netEffect: room > 0 ? "Contrat d'au moins 10 ans ; taxe anticipative et frais d'assurance à déduire de l'avantage." : null,
      conditions: ["Plafond également limité par votre revenu professionnel (non calculé ici).", ...(hasOldMortgage ? [`Votre prêt hypothécaire antérieur à ${oldRegimeBefore} peut déjà utiliser cette corbeille : vérifiez avant de souscrire.`] : []), "Bénéficiaires limités (conjoint, parents jusqu'au 2e degré)."],
      deadline: dec31, status: room <= 0 ? "used" : used > 0 ? "partial" : "available", feasibility: yearOver ? 0 : 0.5, link: null, simulate: { ltsExtra: room },
    });
  });

  // 3. Frais réels vs forfait
  base.persons.forEach((p, i) => {
    const e = profile.persons[i].employee; if (!e || p.profCostsMethod == null) return;
    if (e.actualCosts == null && (e.commuteKmOneWay ?? 0) >= 30) {
      out.push({ key: `costs${i}`, title: "Comparer frais réels et forfait", description: `Avec ${e.commuteKmOneWay} km aller simple, vos frais réels pourraient dépasser le forfait de ${E(p.profCosts ?? 0)}. Saisissez une estimation de vos frais réels pour la comparer.`,
        saving: null, netEffect: "Les frais réels doivent être prouvés (kilomètres, factures).", conditions: ["Le montant forfaitaire au kilomètre n'est pas paramétré : estimation à faire vous-même."], deadline: null, status: "available", feasibility: 0.4, link: { href: "/parametres/profil-fiscal?etape=revenus", label: "Saisir les frais réels" } });
    } else if (e.actualCosts != null) {
      const alt = sim((pp) => { pp.persons[i].employee!.actualCosts = null; });
      out.push({ key: `costs${i}`, title: "Frais réels ou forfait", description: p.profCostsMethod === "reels" ? "Vos frais réels dépassent le forfait : ils sont retenus." : "Le forfait est plus avantageux que vos frais réels : il est retenu.", saving: p.profCostsMethod === "reels" ? Math.round(-alt) : 0, netEffect: null, conditions: ["Conservez les justificatifs des frais réels."], deadline: null, status: "used", feasibility: 1, link: null });
    }
  });

  // 4. Exonération des dividendes via la déclaration
  if (app.dividends && (app.dividends.recoverable ?? 0) > 0) {
    out.push({ key: "dividends", title: "Récupérer le précompte sur vos dividendes", description: `Déclarez vos dividendes d'actions pour récupérer environ ${E(app.dividends.recoverable!)} de précompte mobilier.`,
      saving: Math.round(app.dividends.recoverable!), netEffect: null, conditions: ["Uniquement les dividendes d'actions (pas les fonds ni sicav).", "À demander dans la déclaration de l'année suivante."], deadline: "Déclaration " + (year + 1), status: "available", feasibility: 1, link: { href: "/patrimoine/investissements?vue=revenus", label: "Dividendes" } });
  }

  // 5. Intérêts d'épargne réglementée répartis entre partenaires
  const ex = getV(params, "savings.regulated_exemption", year), wr = getV(params, "savings.regulated_wht_rate", year);
  if (ex != null && wr != null && app.regulatedInterest.length) {
    const over = app.regulatedInterest.filter((h) => h.taxable > 0);
    const under = profile.persons.length === 2 ? Math.max(ex * 2 - app.regulatedInterest.reduce((a, h) => a + h.gross, 0), 0) : 0;
    if (over.length) {
      const shift = Math.min(over.reduce((a, h) => a + h.taxable, 0), under);
      out.push({ key: "interest", title: "Répartir l'épargne réglementée", description: `${over.map((h) => h.holder).join(", ")} dépasse l'exonération de ${E(ex)} d'intérêts.${profile.persons.length === 2 ? " Un compte au nom de votre partenaire utiliserait son exonération." : ""}`,
        saving: profile.persons.length === 2 ? Math.round(shift * wr / 100) : 0, netEffect: null, conditions: ["L'exonération est personnelle (compte joint : moitié chacun).", "Taux d'intérêt des comptes à comparer."], deadline: null, status: profile.persons.length === 2 ? "available" : "na", feasibility: 0.7, link: { href: "/patrimoine/fiscalite?detail=placements", label: "Intérêts" } });
    }
  }

  // 6. Libéralités avant le 31/12
  const gmin = getV(params, "gifts.min", year), grate = getV(params, "gifts.rate", year);
  if (gmin != null && grate != null) {
    const i = 0; const cur = profile.persons[i].deductions.donations ?? 0;
    const s100 = sim((p) => { p.persons[i].deductions.donations = cur + 100; });
    if (s100 > 0) out.push({ key: "gifts", title: "Dons à une institution agréée", description: `Un don de ${E(100)} avant le ${dec31} réduit votre impôt d'environ ${E(s100)}.`, saving: Math.round(s100), netEffect: `Coût net d'un don de ${E(100)} : environ ${E(100 - s100)}.`, conditions: [`Au moins ${E(gmin)} par institution agréée et par an.`, "Plafonné à 10 % du revenu net."], deadline: dec31, status: cur > 0 ? "partial" : "available", feasibility: yearOver ? 0 : 0.3, link: null, simulate: { donationExtra: 100 } });
  }

  // 7. Enfants et frais de garde
  const kids = profile.dependants.filter((d) => d.kind === "child");
  const careAge = getV(params, "childcare.max_age", year); // âge limite paramétré ; absent : pas de suggestion
  const youngNoCare = careAge == null ? [] : kids.filter((d) => d.birthYear != null && year - d.birthYear < careAge && d.childcarePaid == null);
  if (youngNoCare.length) out.push({ key: "childcare", title: "Frais de garde d'enfants", description: `${youngNoCare.length} enfant(s) de moins de ${careAge} ans sans frais de garde saisis : crèche, accueil extrascolaire et stages agréés donnent droit à une réduction.`, saving: null, netEffect: null, conditions: ["Attestation fiscale de l'organisme de garde.", "Plafond journalier par enfant."], deadline: "Déclaration " + (year + 1), status: "available", feasibility: 0.8, link: { href: "/parametres/profil-fiscal?etape=deductions", label: "Compléter" } });

  // 8. Répartition des déductions entre partenaires (imposition commune)
  if (base.joint && profile.persons.length === 2) {
    const m = base.persons.map((p) => p.marginalBracketPct ?? 0);
    const p2 = profile.persons[1];
    if ((p2.deductions.pensionSavings ?? 0) === 0 && (p2.employee || p2.selfEmployed)) {
      const c30 = getV(params, "pension.ceiling_30", year);
      const s = c30 != null ? sim((p) => { p.persons[1].deductions.pensionSavings = c30; p.persons[1].deductions.pensionRegime = "30"; }) : null;
      if (s != null && s > 0) out.push({ key: "partnerPension", title: `Épargne-pension de ${p2.label}`, description: "L'épargne-pension est personnelle : un contrat au nom de votre partenaire double l'avantage du ménage.", saving: Math.round(s), netEffect: "Argent bloqué jusqu'à la pension ; taxe anticipative vers 60 ans.", conditions: ["Le partenaire doit avoir un revenu imposable suffisant."], deadline: dec31, status: "available", feasibility: yearOver ? 0 : 0.7, link: null });
    }
    void m;
  }

  // 9. Éléments du package salarial (sujet de discussion, sans garantie)
  const e0 = profile.persons[0].employee;
  if (e0 && e0.grossTaxable != null) {
    const missing: string[] = [];
    if (e0.teleworkMonthly == null) missing.push("indemnité de bureau (télétravail)");
    if (e0.bikeAllowance == null) missing.push("indemnité vélo");
    if (e0.cao90Bonus == null) missing.push("bonus salarial collectif (CCT 90)");
    if (missing.length) out.push({ key: "package", title: "Éléments du package salarial", description: `À discuter avec votre employeur : ${missing.join(", ")}. Ces éléments sont exonérés ou peu taxés dans les limites légales.`, saving: null, netEffect: null, conditions: ["Dépend de la politique de l'employeur et des conventions sectorielles.", "Aucun montant garanti."], deadline: null, status: "available", feasibility: 0.2, link: null, discussion: true });
  }

  // 10. Plus-values : utiliser l'exonération restante
  if (app.cgt && app.cgt.unusedExemption != null && app.cgt.unusedExemption > 0) {
    const rate = getV(params, "cgt.rate", year);
    out.push({ key: "cgt", title: "Exonération des plus-values encore disponible", description: `Il reste environ ${E(app.cgt.unusedExemption)} d'exonération de plus-values pour ${year}. Réaliser des plus-values latentes avant le ${dec31} les mettrait à l'abri, dans cette limite.`,
      saving: rate != null && app.unrealizedGain != null ? Math.round(Math.min(app.cgt.unusedExemption, Math.max(app.unrealizedGain, 0)) * rate / 100) : null, netEffect: "Plus-value latente approximative (valeur actuelle − prix d'acquisition, sans la règle de la valeur au 31/12/2025). Avantage différé : l'impôt évité porte sur une plus-value future. Frais de transaction et TOB à déduire.", conditions: ["Vendre puis racheter le même titre peut être considéré comme un abus fiscal : à éviter.", "L'exonération non utilisée est en partie reportable (paramètre)."], deadline: dec31, status: "available", feasibility: yearOver ? 0 : 0.3, link: { href: "/patrimoine/investissements", label: "Placements" } });
  }
  if (app.cgt && (app.cgt.estimatedTax ?? 0) > 0) {
    out.push({ key: "cgtLoss", title: "Plus-values imposables cette année", description: `Vos plus-values nettes dépassent l'exonération. Des moins-values réalisées la même année se compensent avec ces plus-values.`, saving: null, netEffect: "Ne vendez pas uniquement pour une raison fiscale.", conditions: ["Compensation dans la même année et la même catégorie d'actifs."], deadline: dec31, status: "available", feasibility: 0.2, link: { href: "/patrimoine/investissements", label: "Placements" } });
  }

  // 11. Précompte trop élevé / trop faible
  if (Math.abs(base.ipp.result) >= 300) {
    const sup = base.ipp.result > 0;
    const selfEmp = profile.persons.some((p) => p.selfEmployed);
    out.push({ key: "withholding", title: sup ? "Supplément à prévoir" : "Précompte supérieur à l'impôt estimé",
      description: sup ? `L'estimation prévoit un supplément d'environ ${E(base.ipp.result)}. Mettez cette somme de côté${selfEmp ? " ou faites un versement anticipé pour éviter la majoration" : ""}.` : `Le remboursement attendu est d'environ ${E(-base.ipp.result)}. Il arrivera après l'enrôlement de la déclaration.`,
      saving: selfEmp && sup ? (base.lines.find((l) => l.id === "increase")?.amount ?? null) : null, netEffect: null, conditions: ["Estimation : l'avertissement-extrait de rôle fait foi."], deadline: selfEmp ? null : `Avant le ${base.assessmentBy ?? "—"}`, status: "available", feasibility: 1, link: null });
  }

  // 12. Obligations de déclaration
  const r = profile.reporting;
  if (r.foreignAccounts === true && r.declaredCPC !== true) out.push({ key: "cpc", title: "Comptes à l'étranger : obligations de déclaration", description: "Les comptes (y compris les comptes-titres) détenus à l'étranger doivent être mentionnés dans la déclaration et communiqués au Point de contact central de la Banque nationale.", saving: null, netEffect: "Obligation légale : des amendes s'appliquent en cas d'oubli.", conditions: ["Une seule communication par compte (sauf changement)."], deadline: "Déclaration " + (year + 1), status: "available", feasibility: 1, link: { href: "/parametres/profil-fiscal?etape=placements", label: "Checklist" } });
  if (r.foreignLifeInsurance === true) out.push({ key: "lifeins", title: "Assurance-vie étrangère : à déclarer", description: "Les contrats d'assurance-vie souscrits à l'étranger se mentionnent dans la déclaration.", saving: null, netEffect: null, conditions: [], deadline: "Déclaration " + (year + 1), status: "available", feasibility: 1, link: null });

  return out;
}

/** Échéance (jj/mm/aaaa) passée : plus rien à gagner de ce côté pour cette année de revenus. */
export function expired(o: Pick<Opportunity, "deadline">, now = new Date()): boolean {
  const m = o.deadline?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return !!m && new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]) + 1) <= now;
}
/** Classement : économie estimée × faisabilité ; les sujets non chiffrés passent après. */
export function rankOpportunities(list: Opportunity[], states: Record<string, string> = {}) {
  return list
    .map((o) => ({ ...o, userStatus: states[o.key] ?? null }))
    .filter((o) => o.status !== "na")
    .sort((a, b) => {
      const done = (x: typeof a) => (x.userStatus ? 1 : 0) + (x.status === "used" ? 1 : 0);
      if (done(a) !== done(b)) return done(a) - done(b);
      return (b.saving ?? 0) * b.feasibility - (a.saving ?? 0) * a.feasibility;
    });
}
