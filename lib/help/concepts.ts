// Base de connaissance : chaque explication est écrite UNE fois ici et réutilisée partout
// (popover ⓘ, panneau d'aide « ? », page Aide & définitions, recherche).
// Les synonymes NL/EN servent à la recherche (« pensioensparen » = « épargne-pension » = « pension savings »).
export type Concept = {
  id: string;
  title: string;
  short: string;            // une phrase (popover)
  body: string[];           // explication complète (paragraphes)
  topic: "methode" | "budget" | "patrimoine" | "placements" | "fiscalite" | "projection";
  pages: string[];          // préfixes de chemins où le concept est pertinent
  related?: string[];
  synonyms?: string[];      // FR/NL/EN, pour la recherche
};

export const TOPICS: Record<Concept["topic"], string> = {
  methode: "Méthodes de calcul", budget: "Budget", patrimoine: "Patrimoine", placements: "Placements", fiscalite: "Fiscalité", projection: "Projections",
};

export const CONCEPTS: Concept[] = [
  // ── Méthodes
  { id: "epargne", title: "Épargne, effet marché et taux d'épargne", topic: "methode", pages: ["/dashboard", "/plan", "/patrimoine"],
    short: "Calculée à partir de ce que vous détenez, jamais saisie : Δ liquidités + argent investi net. Les cours forment l'effet marché.",
    body: ["Épargne totale (stock) = liquidités (soldes de fin de mois) + investissements + épargne-pension, à leur valeur de marché.", "Épargne du mois = variation des liquidités + argent propre investi net (achats − ventes).", "Effet marché = variation due aux cours, calculée position par position ; les actions reçues de l'employeur forment une ligne à part.", "Contrôle : variation du stock = épargne + effet marché + actions reçues ; un écart est signalé.", "Mois sans soldes : ancienne méthode (catégories « Épargne »), marquée « Historique (méthode ancienne) »."],
    related: ["patrimoine-net", "actions-employeur"], synonyms: ["savings rate", "spaarquote", "sparen", "taux d epargne", "effet marche"] },
  { id: "patrimoine-net", title: "Patrimoine net", topic: "methode", pages: ["/dashboard", "/patrimoine"],
    short: "Liquidités + placements + épargne-pension + non coté − dettes restantes.",
    body: ["Les liquidités viennent du dernier solde de fin de mois saisi.", "Les placements cotés sont comptés au prix d'acquisition ou en valeur de marché selon votre choix.", "Les dettes sont le capital restant dû, remboursements anticipés déduits. Un mois sans solde est un trou dans l'historique, jamais un zéro."],
    related: ["valorisation", "dettes"], synonyms: ["net worth", "nettovermogen", "vermogen", "patrimoine"] },
  { id: "valorisation", title: "Prix d'acquisition ou valeur de marché", topic: "methode", pages: ["/dashboard", "/patrimoine"],
    short: "Prix d'acquisition = ce que vous avez payé ; valeur de marché = dernier cours connu.",
    body: ["Le prix d'acquisition comprend les frais et taxes payés à l'achat.", "La valeur de marché utilise le dernier cours connu ; une position sans cours valide est exclue et signalée.", "Le badge de date indique le cours le plus ancien utilisé."],
    related: ["patrimoine-net", "cours-perime"], synonyms: ["market value", "marktwaarde", "aanschafprijs", "cost basis"] },
  { id: "cours-perime", title: "Cours périmé ou manquant", topic: "placements", pages: ["/patrimoine"],
    short: "Un cours plus ancien que le seuil de fraîcheur peut fausser la valeur de marché.",
    body: ["Les cours sont repris automatiquement quand c'est possible ; sinon saisissez-les dans Positions.", "Une position sans cours est exclue de la valeur de marché (jamais comptée à zéro)."], synonyms: ["stale price", "koers", "prix"] },
  { id: "recurrents", title: "Détection des charges récurrentes", topic: "methode", pages: ["/parametres/charges-fixes"],
    short: "Dépenses présentes presque tous les mois sur 12 mois, à montant stable.",
    body: ["Charges fixes : au moins 3 mois et écart ≤ 15 % ; charges variables : au moins 6 mois et écart ≤ 8 %.", "Détection automatique à partir de vos saisies mensuelles ; la prochaine échéance est le mois qui suit la dernière saisie.", "Vous pouvez marquer une catégorie comme non récurrente ; elle sort alors du total."], synonyms: ["recurring", "vaste kosten", "abonnements"] },
  { id: "ratios", title: "Ratios et seuils", topic: "budget", pages: ["/plan/analyse"],
    short: "Chaque ratio compare une dépense ou une épargne aux revenus ; les seuils sont réglables.",
    body: ["Sain, À surveiller et Critique dépendent de seuils que vous pouvez modifier.", "Un ratio non calculable (revenus manquants) affiche « — » ou « Non applicable », jamais 0 %."], synonyms: ["ratio", "drempel", "threshold"] },
  { id: "budget-mois", title: "Reste à dépenser", topic: "budget", pages: ["/plan", "/input"],
    short: "Revenus − charges fixes (payées et prévues) − objectif d'épargne − dépenses variables.",
    body: ["Par jour restant = reste ÷ jours restants, aujourd'hui compris.", "La barre passe à l'ambre puis au rouge seulement si vous dépensez plus vite que prévu.", "Mêmes chiffres dans la Saisie et dans Flux : un seul calcul."], synonyms: ["kakeibo", "budget", "reste a vivre"] },
  { id: "piliers", title: "Piliers (Kakeibo)", topic: "budget", pages: ["/plan", "/parametres/categories"],
    short: "Essentiel, Plaisir, Culture, Imprévu : chaque catégorie de dépenses variables appartient à un pilier, choisi une fois.",
    body: ["Les charges fixes forment leur propre groupe.", "Flux compare chaque pilier à la moyenne des 3 mois précédents."], synonyms: ["kakeibo", "essentiel", "plaisir", "culture", "imprevu"] },
  // ── Placements
  { id: "xirr", title: "Rendement de l'investisseur (XIRR)", topic: "placements", pages: ["/patrimoine/investissements"],
    short: "Rendement annuel de votre argent, en tenant compte du moment de chaque versement.",
    body: ["Calculé sur vos flux réels (achats, ventes, dividendes) et la valeur actuelle.", "Les actions offertes par l'employeur y apparaissent comme un gain, puisque vous ne les avez pas payées."], related: ["twr"], synonyms: ["internal rate of return", "irr", "intern rendement", "rendement"] },
  { id: "twr", title: "Rendement des placements (TWR)", topic: "placements", pages: ["/patrimoine/investissements"],
    short: "Performance des placements eux-mêmes, indépendamment du moment de vos versements.",
    body: ["Chaînage des rendements entre deux flux ; il faut un cours la veille de chaque flux.", "Si un cours manque, le TWR n'est pas calculé et la raison est indiquée."], related: ["xirr"], synonyms: ["time weighted return", "tijdsgewogen rendement"] },
  { id: "vni", title: "Valeur nette d'inventaire (VNI)", topic: "placements", pages: ["/patrimoine"],
    short: "Prix d'une part de fonds publié par le gestionnaire, à une date donnée.", body: ["Les fonds non cotés (épargne-pension) sont valorisés à leur VNI ou au relevé de l'assureur."], synonyms: ["nav", "net asset value", "netto-inventariswaarde", "niw"] },
  { id: "frais-courants", title: "Frais courants (TER)", topic: "placements", pages: ["/patrimoine/investissements"],
    short: "Frais annuels d'un fonds, prélevés dans sa valeur.", body: ["Exprimés en % par an ; ils réduisent le rendement chaque année."], synonyms: ["ongoing charges", "ter", "lopende kosten"] },
  { id: "actions-employeur", title: "Actions de l'employeur", topic: "placements", pages: ["/patrimoine/investissements?vue=positions&origine=employeur", "/patrimoine/investissements"],
    short: "Plus-value = valeur actuelle de tous vos lots − l'argent que vous avez réellement payé ; le % se calcule sur cet argent.",
    body: ["Lots achetés : % sur le prix payé. Lots de matching ou gratuits : gain en € seulement (« Reçu gratuitement »).", "Exemple : 1 000 € payés, 1 action offerte par action achetée, valeur 2 400 € → +1 400 € = +140 %.", "XIRR sur votre argent : seuls vos paiements sont des flux. Le TWR reste la performance du cours.", "L'avantage imposable des actions reçues est traité dans Fiscalité ; il ne change pas ce calcul."],
    related: ["matching", "vesting", "blocage"], synonyms: ["employer shares", "werkgever", "esop", "plan salarie"] },
  { id: "matching", title: "Matching", topic: "placements", pages: ["/patrimoine/investissements?vue=positions&origine=employeur"],
    short: "Votre employeur vous offre des actions en proportion de celles que vous achetez via le plan (par exemple 1 offerte pour 2 achetées).", body: [], related: ["actions-employeur"], synonyms: ["matching shares", "bonusaandelen"] },
  { id: "vesting", title: "Vesting (acquisition définitive)", topic: "placements", pages: ["/patrimoine/investissements?vue=positions&origine=employeur"],
    short: "Des actions promises (RSU/PSU) ne vous appartiennent qu'à une date donnée, souvent si vous êtes toujours dans l'entreprise.", body: ["Avant cette date, elles sont « non acquises » et ne comptent pas dans votre patrimoine (option dans Actions employeur)."], related: ["actions-employeur"], synonyms: ["rsu", "psu", "verwerving", "unvested", "non acquis"] },
  { id: "blocage", title: "Période de blocage", topic: "placements", pages: ["/patrimoine/investissements?vue=positions&origine=employeur"],
    short: "Les actions sont à vous mais vous ne pouvez pas les vendre avant une date.", body: ["Elles comptent dans votre patrimoine, avec la mention « Bloqué jusqu'au … »."], related: ["actions-employeur"], synonyms: ["lock-up", "onbeschikbaarheid", "indisponibilité"] },
  { id: "allocation", title: "Allocation", topic: "placements", pages: ["/patrimoine/investissements"],
    short: "Répartition de vos placements par classe d'actifs, région et devise.", body: ["Les positions non classées apparaissent à part, jamais réparties au hasard."], synonyms: ["asset allocation", "spreiding"] },
  { id: "dettes", title: "Capital restant dû", topic: "patrimoine", pages: ["/patrimoine/dettes"],
    short: "Montant encore à rembourser selon l'échéancier, remboursements anticipés déduits.",
    body: ["Échéancier théorique calculé à partir du montant, du taux, de la durée et de la mensualité.", "Un financement à 0 % n'a pas d'intérêts restants."], synonyms: ["debt", "schuld", "lening", "outstanding balance"] },
  // ── Projection
  { id: "monte-carlo", title: "Simulation probabiliste (P10 / P50 / P90)", topic: "projection", pages: ["/plan/projection"],
    short: "Des milliers de trajectoires aléatoires : P10 = 1 chance sur 10 de faire moins, P90 = 1 sur 10 de faire plus.",
    body: ["Chaque classe d'actifs a un rendement et une volatilité supposés ; l'inflation et les frais sont déduits.", "Une simulation n'est ni une prévision ni un conseil : les rendements passés ou supposés ne garantissent rien."], synonyms: ["monte carlo", "p10", "p90", "mediane", "simulation"] },
  { id: "objectifs", title: "Projets & objectifs", topic: "projection", pages: ["/plan/objectifs"],
    short: "Une cible, une date, un versement mensuel : le plan dit si c'est dans les temps.", body: ["Versement requis = (cible − actuel) / mois restants (avec rendement pour les objectifs d'investissement).", "Faisabilité comparée à votre capacité d'épargne (Hypothèses) : la valeur saisie, sinon l'épargne réelle moyenne (variation des soldes + net investi) des 6 derniers mois complets.", "Montant actuel lu automatiquement (montants mis de côté, solde du compte, valeur des investissements, capital remboursé) ou saisi à la main."], synonyms: ["goals", "doelen", "projet", "mariage"] },
  { id: "flux", title: "Flux du mois", topic: "budget", pages: ["/plan"],
    short: "Revenus nets − charges fixes = Disponible ; − variables, épargne et versements prévus = Reste libre.", body: ["Charges fixes : saisies du mois, sinon le montant que vous avez confirmé, sinon la prévision des Récurrents (à confirmer).", "Un terme inconnu rend le résultat inconnu : rien n'est remplacé par zéro."], synonyms: ["budget", "reste à vivre", "cash flow"] },
  // ── Fiscalité
  { id: "annee-revenus", title: "Année de revenus et exercice d'imposition", topic: "fiscalite", pages: ["/patrimoine/fiscalite", "/parametres/fiscalite"],
    short: "Les revenus 2026 sont imposés pour l'exercice d'imposition 2027.", body: ["Tous les paramètres sont rattachés à une année de revenus ; un paramètre manquant est signalé, jamais remplacé par l'année précédente sans votre accord (« Provisoire »)."], synonyms: ["inkomstenjaar", "aanslagjaar", "income year", "assessment year"] },
  { id: "parametres-fiscaux", title: "Paramètres fiscaux", topic: "fiscalite", pages: ["/patrimoine/fiscalite", "/parametres/fiscalite"],
    short: "Chaque taux et plafond a une source, une date de vérification et un statut.", body: ["« Vérifié » : confirmé par une source publique. « À vérifier » : source privée ou montant non publié. Valeur inconnue : le calcul concerné est signalé."], synonyms: ["tax parameters", "fiscale parameters", "barème"] },
  { id: "bareme", title: "Barème et quotité exemptée", topic: "fiscalite", pages: ["/patrimoine/fiscalite"],
    short: "L'impôt est progressif par tranches ; la quotité exemptée est imposée aux taux les plus bas puis déduite.",
    body: ["Suppléments pour enfants et personnes à charge ajoutés à la quotité.", "Le quotient conjugal transfère une partie du revenu vers le partenaire au revenu le plus faible (imposition commune)."], synonyms: ["belastingschaal", "belastingvrije som", "tax brackets", "tax-free allowance", "quotient conjugal", "huwelijksquotiënt"] },
  { id: "additionnels", title: "Additionnels communaux", topic: "fiscalite", pages: ["/patrimoine/fiscalite"],
    short: "Pourcentage de l'impôt fixé par votre commune.", body: ["Indiqué sur l'avertissement-extrait de rôle ou le site de la commune ; sans ce taux, l'estimation est incomplète."], synonyms: ["gemeentebelasting", "aanvullende gemeentebelasting", "municipal surcharge"] },
  { id: "frais-pro", title: "Frais professionnels", topic: "fiscalite", pages: ["/patrimoine/fiscalite"],
    short: "Forfait légal ou frais réels prouvés : le plus avantageux est retenu.", body: ["Le forfait est un pourcentage du revenu, plafonné ; les frais réels exigent des justificatifs."], synonyms: ["beroepskosten", "professional expenses", "forfait"] },
  { id: "precompte-pro", title: "Précompte professionnel", topic: "fiscalite", pages: ["/patrimoine/fiscalite"],
    short: "Avance d'impôt retenue sur le salaire ; imputée sur l'impôt final.", body: ["Remboursement ou supplément = impôt final − précomptes et versements anticipés."], synonyms: ["bedrijfsvoorheffing", "withholding tax", "salary withholding"] },
  { id: "epargne-pension", title: "Épargne-pension", topic: "fiscalite", pages: ["/patrimoine/investissements?vue=pension", "/patrimoine/fiscalite"],
    short: "Réduction d'impôt de 30 % (plafond de base) ou 25 % (plafond majoré) ; taxe anticipative vers 60 ans.",
    body: ["Le régime se choisit auprès de la banque ou de l'assureur pour toute l'année.", "Argent bloqué jusqu'à la pension ; un retrait anticipé est lourdement taxé."], related: ["epargne-long-terme"], synonyms: ["pensioensparen", "pension savings", "pensioenspaarfonds", "taxe anticipative", "anticipatieve heffing"] },
  { id: "epargne-long-terme", title: "Épargne à long terme", topic: "fiscalite", pages: ["/patrimoine/fiscalite"],
    short: "Réduction de 30 % sur des primes d'assurance-vie, dans une corbeille plafonnée.", body: ["Contrat d'au moins 10 ans ; la corbeille peut être partagée avec un ancien prêt hypothécaire."], synonyms: ["langetermijnsparen", "long-term savings"] },
  { id: "dividendes", title: "Dividendes et exonération", topic: "fiscalite", pages: ["/patrimoine/fiscalite", "/patrimoine/investissements"],
    short: "Précompte mobilier retenu à la source ; une partie est récupérable via la déclaration (actions uniquement).", body: ["Les fonds et sicav ne donnent pas droit à l'exonération."], synonyms: ["roerende voorheffing", "dividend", "withholding", "vrijstelling dividenden"] },
  { id: "epargne-reglementee", title: "Épargne réglementée", topic: "fiscalite", pages: ["/patrimoine/fiscalite"],
    short: "Intérêts exonérés jusqu'à un plafond par personne ; précompte au-delà.", body: ["Compte joint : moitié des intérêts par titulaire."], synonyms: ["gereglementeerde spaarrekening", "regulated savings", "spaarrekening", "intérêts"] },
  { id: "tob", title: "Taxe sur les opérations de bourse (TOB)", topic: "fiscalite", pages: ["/patrimoine/investissements", "/patrimoine/fiscalite"],
    short: "Prélevée à chaque achat ou vente, à un taux qui dépend du type de titre, avec un plafond.", body: ["Le taux dépend de la catégorie (actions, ETF distribuants ou capitalisants, enregistrement)."], synonyms: ["beurstaks", "taks op de beursverrichtingen", "stock exchange tax"] },
  { id: "plus-values", title: "Taxe sur les plus-values", topic: "fiscalite", pages: ["/patrimoine/fiscalite", "/patrimoine/investissements"],
    short: "Plus-values réalisées depuis 2026, au-delà d'une exonération annuelle ; valeur de référence au 31/12/2025.", body: ["Calcul lot par lot à partir de vos transactions.", "L'exonération non utilisée est en partie reportable."], synonyms: ["meerwaardebelasting", "capital gains tax", "cgt"] },
  { id: "reynders", title: "Taxe Reynders", topic: "fiscalite", pages: ["/patrimoine/investissements"],
    short: "Précompte sur la composante intérêts d'un fonds obligataire, à la vente.", body: [], synonyms: ["reynderstaks", "reynders tax"] },
  { id: "comptes-titres", title: "Taxe sur les comptes-titres", topic: "fiscalite", pages: ["/patrimoine/fiscalite"],
    short: "Due si la valeur moyenne d'un compte-titres dépasse le seuil légal.", body: [], synonyms: ["effectentaks", "securities account tax", "jter"] },
  { id: "precompte-immobilier", title: "Précompte immobilier", topic: "fiscalite", pages: ["/patrimoine/fiscalite"],
    short: "Taxe régionale annuelle calculée sur le revenu cadastral indexé, avec additionnels.", body: ["Le montant réel de l'avertissement-extrait de rôle prime sur l'estimation."], synonyms: ["onroerende voorheffing", "property tax", "revenu cadastral", "kadastraal inkomen"] },
  { id: "opportunites", title: "Opportunités fiscales", topic: "fiscalite", pages: ["/patrimoine/fiscalite"],
    short: "Optimisations légales et courantes, chiffrées en recalculant votre impôt avec et sans l'action.", body: ["Classement : économie estimée × facilité de mise en œuvre. Aucun montant garanti."], synonyms: ["tax saving", "belastingvoordeel", "optimisation"] },
  { id: "simulation-fiscale", title: "Estimation fiscale", topic: "fiscalite", pages: ["/patrimoine/fiscalite"],
    short: "Simulation pour préparer la déclaration — pas une déclaration ni un conseil fiscal.",
    body: ["Chaque montant s'ouvre pour montrer son calcul, ses données d'entrée et ses paramètres.", "Non estimés (signalés quand ils s'appliquent) : réduction pour revenus de remplacement, crédit d'impôt pour enfants, bonus logement flamand, régularisation de la cotisation spéciale de sécurité sociale.", "Pas de comparaison automatique avec Tax-Calc (site protégé contre les robots)."], related: ["parametres-fiscaux", "annee-revenus"], synonyms: ["belastingsimulatie", "tax estimate", "impôt", "personenbelasting", "ipp"] },
  { id: "confidentialite", title: "Mode confidentialité", topic: "methode", pages: ["/"],
    short: "Masque tous les montants à l'écran ; les pourcentages restent visibles.", body: ["Activable avec l'icône œil ou la recherche (« Masquer les montants »)."], synonyms: ["privacy", "privé", "flouter"] },
];

export const conceptById = (id: string) => CONCEPTS.find((c) => c.id === id);
export const conceptsForPath = (path: string) => CONCEPTS.filter((c) => c.pages.some((p) => (p === "/" ? false : path === p || path.startsWith(p + "/") || path.startsWith(p + "?"))));
