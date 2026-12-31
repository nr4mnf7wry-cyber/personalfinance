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
    body: ["Épargne totale (stock) = liquidités (soldes de fin de mois) + investissements + épargne-pension, à leur valeur de marché.", "Épargne du mois = variation des liquidités + argent propre investi net (achats − ventes).", "Effet marché = variation due aux cours, calculée position par position ; les actions reçues de l'employeur forment une ligne à part.", "Contrôle : variation du stock = épargne + effet marché + actions reçues ; un écart est signalé.", "Mois sans soldes : épargne inconnue."],
    related: ["patrimoine-net", "actions-employeur"], synonyms: ["savings rate", "spaarquote", "sparen", "taux d epargne", "effet marche"] },
  { id: "patrimoine-net", title: "Patrimoine net", topic: "methode", pages: ["/dashboard", "/patrimoine"],
    short: "Actifs − dettes, tous à la date du dernier solde de fin de mois saisi.",
    body: ["Actifs : comptes, placements, épargne-pension, actions de l'employeur et biens que vous ajoutez (immobilier, véhicule, prêt accordé, parts de société…), à leur valeur actuelle.", "Dettes : capital restant dû des prêts déjà commencés, remboursements anticipés déduits. Un mois sans solde est un trou dans la courbe, jamais un zéro.", "Une variation se partage en trois : épargné, valeur des actifs (cours, actions reçues, évolution des biens) et dettes remboursées (capital)."],
    related: ["actifs", "valorisation", "dettes"], synonyms: ["net worth", "nettovermogen", "vermogen", "patrimoine"] },
  { id: "compte-a-deux", title: "Compte à deux : ce que montre un prénom", topic: "methode", pages: ["/dashboard", "/patrimoine", "/plan", "/parametres/foyer"],
    short: "Ce qui est à la personne en entier, plus la moitié de ce qui est commun.",
    body: ["Les charges sont communes ; chaque revenu est à une personne ; chaque bien, prêt, compte ou placement est à l'un, à l'autre ou aux deux. À deux = la somme des deux prénoms.", "Avant le premier mois à deux, chacun garde ses propres dépenses, biens et comptes. Le passage au commun s'appelle « Mise en commun » : ni épargne, ni gain.", "La vue d'un prénom se consulte ; on modifie dans « À deux » ou dans la Saisie. Les impôts et les fiches de paie restent visibles par la personne concernée seulement."],
    related: ["patrimoine-net"], synonyms: ["couple", "ménage", "fusion", "partenaire", "gezin", "partner", "joint account", "household"] },
  { id: "actifs", title: "Valeur d'un bien", topic: "patrimoine", pages: ["/patrimoine"],
    short: "Prix d'achat, puis vos estimations ; ensuite l'évolution par an que vous indiquez.",
    body: ["Entre deux montants connus, la valeur suit une ligne droite. Après la dernière estimation, elle évolue du pourcentage par an indiqué ; sans pourcentage, elle reste stable.", "« Ma part » s'applique à la valeur du bien, pas au prêt : encodez votre part du prêt.", "Un bien compte de sa date d'achat à sa date de vente. « À moi » = valeur − prêts liés."],
    related: ["patrimoine-net", "dettes"], synonyms: ["asset", "huis", "maison", "voiture", "immobilier", "waarde", "activa"] },
  { id: "valorisation", title: "Valeur actuelle et gain", topic: "methode", pages: ["/dashboard", "/patrimoine"],
    short: "Valeur = quantité × dernier cours connu ; gain = valeur − ce que vous avez payé, frais compris.",
    body: ["Une position sans cours est comptée à son prix d'achat dans le patrimoine et signalée « à compléter » ; son gain n'est pas calculé.", "Pour les actions de l'employeur, le gain se mesure sur l'argent que vous avez réellement payé."],
    related: ["patrimoine-net", "cours-perime"], synonyms: ["market value", "marktwaarde", "aanschafprijs", "cost basis", "prix d'acquisition"] },
  { id: "cours-perime", title: "Cours périmé ou manquant", topic: "placements", pages: ["/patrimoine"],
    short: "Un cours plus ancien que le seuil de fraîcheur peut fausser la valeur.",
    body: ["Les cours sont repris automatiquement quand c'est possible ; sinon saisissez-les dans Positions.", "Une position sans cours est comptée à son prix d'achat (jamais à zéro) et signalée."], synonyms: ["stale price", "koers", "prix"] },
  { id: "recurrents", title: "Détection des charges récurrentes", topic: "methode", pages: ["/parametres/charges-fixes"],
    short: "Dépenses présentes presque tous les mois sur 12 mois, à montant stable.",
    body: ["Charges fixes : au moins 3 mois et écart ≤ 15 % ; charges variables : au moins 6 mois et écart ≤ 8 %.", "Détection automatique à partir de vos saisies mensuelles ; la prochaine échéance est le mois qui suit la dernière saisie.", "Vous pouvez marquer une catégorie comme non récurrente ; elle sort alors du total."], synonyms: ["recurring", "vaste kosten", "abonnements"] },
  { id: "ratios", title: "Ratios et seuils", topic: "budget", pages: ["/plan/analyse"],
    short: "Chaque ratio compare une dépense ou une épargne aux revenus ; les seuils sont réglables.",
    body: ["Sain, À surveiller et Critique dépendent de seuils que vous pouvez modifier.", "Un ratio non calculable (revenus manquants) affiche « — » ou « Non applicable », jamais 0 %."], synonyms: ["ratio", "drempel", "threshold"] },
  { id: "budget-mois", title: "Reste à dépenser", topic: "budget", pages: ["/plan", "/input"],
    short: "Revenus (reçus, sinon attendus) − charges fixes (payées et prévues) − objectif d'épargne − dépenses variables.",
    body: ["Par jour restant = reste ÷ jours restants, aujourd'hui compris.", "La barre passe à l'ambre puis au rouge seulement si vous dépensez plus vite que prévu.", "Mêmes chiffres dans la Saisie et dans Flux : un seul calcul."], synonyms: ["kakeibo", "budget", "reste a vivre"] },
  { id: "piliers", title: "Piliers (Kakeibo)", topic: "budget", pages: ["/plan", "/parametres/categories"],
    short: "Essentiel, Plaisir, Culture, Imprévu : chaque catégorie de dépenses variables appartient à un pilier, choisi une fois.",
    body: ["Les charges fixes forment leur propre groupe.", "Flux compare chaque pilier à la moyenne des 3 mois précédents."], synonyms: ["kakeibo", "essentiel", "plaisir", "culture", "imprevu"] },
  // ── Placements
  { id: "vni", title: "Valeur nette d'inventaire (VNI)", topic: "placements", pages: ["/patrimoine"],
    short: "Prix d'une part de fonds publié par le gestionnaire, à une date donnée.", body: ["Les fonds non cotés (épargne-pension) sont valorisés à leur VNI ou au relevé de l'assureur."], synonyms: ["nav", "net asset value", "netto-inventariswaarde", "niw"] },
  { id: "frais-courants", title: "Frais courants (TER)", topic: "placements", pages: ["/patrimoine/investissements"],
    short: "Frais annuels d'un fonds, prélevés dans sa valeur.", body: ["Exprimés en % par an ; ils réduisent le rendement chaque année."], synonyms: ["ongoing charges", "ter", "lopende kosten"] },
  { id: "actions-employeur", title: "Actions de l'employeur", topic: "placements", pages: ["/patrimoine/actions-employeur", "/patrimoine/investissements"],
    short: "Plus-value = valeur actuelle de tous vos lots − l'argent que vous avez réellement payé ; le % se calcule sur cet argent.",
    body: ["Lots achetés : % sur le prix payé. Lots de matching ou gratuits : gain en € seulement (« Reçu gratuitement »).", "Exemple : 1 000 € payés, 1 action offerte par action achetée, valeur 2 400 € → +1 400 € = +140 %.", "XIRR sur votre argent : seuls vos paiements sont des flux. Le TWR reste la performance du cours.", "L'avantage imposable des actions reçues est traité dans Fiscalité ; il ne change pas ce calcul."],
    related: ["matching", "vesting", "blocage"], synonyms: ["employer shares", "werkgever", "esop", "plan salarie"] },
  { id: "matching", title: "Matching", topic: "placements", pages: ["/patrimoine/actions-employeur"],
    short: "Votre employeur vous offre des actions en proportion de celles que vous achetez via le plan (par exemple 1 offerte pour 2 achetées).", body: [], related: ["actions-employeur"], synonyms: ["matching shares", "bonusaandelen"] },
  { id: "vesting", title: "Vesting (acquisition définitive)", topic: "placements", pages: ["/patrimoine/actions-employeur"],
    short: "Des actions promises (RSU/PSU) ne vous appartiennent qu'à une date donnée, souvent si vous êtes toujours dans l'entreprise.", body: ["Avant cette date, elles sont « non acquises » et ne comptent pas dans votre patrimoine (option dans Actions employeur)."], related: ["actions-employeur"], synonyms: ["rsu", "psu", "verwerving", "unvested", "non acquis"] },
  { id: "blocage", title: "Période de blocage", topic: "placements", pages: ["/patrimoine/actions-employeur"],
    short: "Les actions sont à vous mais vous ne pouvez pas les vendre avant une date.", body: ["Elles comptent dans votre patrimoine, avec la mention « Bloqué jusqu'au … »."], related: ["actions-employeur"], synonyms: ["lock-up", "onbeschikbaarheid", "indisponibilité"] },
  { id: "allocation", title: "Allocation", topic: "placements", pages: ["/patrimoine/investissements"],
    short: "Répartition de vos placements par classe d'actifs, région et devise.", body: ["Les positions non classées apparaissent à part, jamais réparties au hasard."], synonyms: ["asset allocation", "spreiding"] },
  { id: "dettes", title: "Capital restant dû", topic: "patrimoine", pages: ["/patrimoine"],
    short: "Montant encore à rembourser selon l'échéancier, remboursements anticipés déduits.",
    body: ["Échéancier théorique calculé à partir du montant, du taux, de la durée et de la mensualité.", "Un prêt compte dès sa date de début. Un financement à 0 % n'a pas d'intérêts restants."], synonyms: ["debt", "schuld", "lening", "outstanding balance", "pret"] },
  // ── Projection
  { id: "monte-carlo", title: "Projection selon le plan", topic: "projection", pages: ["/plan/projection"],
    short: "Patrimoine actuel + épargne du plan + évolution des actifs + dettes remboursées. Fourchette : 8 chances sur 10.",
    body: ["Comptes et placements sont simulés avec les rendements et volatilités des Hypothèses ; chaque bien suit sa propre évolution ; les dettes suivent leur échéancier.", "Au-delà du plan (10 ou 20 ans), l'épargne annuelle est celle de la dernière année du plan, modifiable.", "Ce n'est ni une prévision ni un conseil."], synonyms: ["monte carlo", "p10", "p90", "mediane", "simulation", "projection"] },
  { id: "objectifs", title: "Projets & objectifs", topic: "projection", pages: ["/plan/annuel"],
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
  { id: "epargne-pension", title: "Épargne-pension", topic: "fiscalite", pages: ["/patrimoine/epargne-pension", "/patrimoine/fiscalite"],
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
