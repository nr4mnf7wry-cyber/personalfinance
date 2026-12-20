// Terminologie fiscale belge officielle, prête pour NL / FR / EN.
export type Lang = "fr" | "nl" | "en";
export const TAX_TERMS: Record<string, Record<Lang, string>> = {
  pensionSavings: { fr: "épargne-pension", nl: "pensioensparen", en: "pension savings" },
  pensionFund: { fr: "fonds d'épargne-pension", nl: "pensioenspaarfonds", en: "pension savings fund" },
  pensionInsurance: { fr: "assurance épargne-pension", nl: "pensioenspaarverzekering", en: "pension savings insurance" },
  advanceTax: { fr: "taxe anticipative", nl: "anticipatieve heffing (voorafbetaalde belasting)", en: "advance tax on pension savings" },
  incomeYear: { fr: "année de revenus", nl: "inkomstenjaar", en: "income year" },
  assessmentYear: { fr: "exercice d'imposition", nl: "aanslagjaar", en: "assessment year" },
  withholdingTax: { fr: "précompte mobilier", nl: "roerende voorheffing", en: "withholding tax" },
  tob: { fr: "taxe sur les opérations de bourse (TOB)", nl: "taks op de beursverrichtingen (TOB)", en: "stock exchange tax (TOB)" },
  regulatedSavings: { fr: "compte d'épargne réglementé", nl: "gereglementeerde spaarrekening", en: "regulated savings account" },
  longTermSavings: { fr: "épargne à long terme", nl: "langetermijnsparen", en: "long-term savings" },
  capitalGainsTax: { fr: "taxe sur les plus-values", nl: "meerwaardebelasting", en: "capital gains tax" },
  reyndersTax: { fr: "taxe Reynders", nl: "Reynderstaks", en: "Reynders tax" },
  nav: { fr: "valeur nette d'inventaire (VNI)", nl: "netto-inventariswaarde (NIW)", en: "net asset value (NAV)" },
  ongoingCharges: { fr: "frais courants", nl: "lopende kosten", en: "ongoing charges" },
};
export const termOf = (k: keyof typeof TAX_TERMS, lang: Lang = "fr") => TAX_TERMS[k][lang];
