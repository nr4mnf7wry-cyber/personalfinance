// Noms de catégories : affichage cohérent et suggestions de nettoyage (jamais appliquées sans confirmation).
// Les données de l'utilisateur restent telles quelles tant qu'il ne valide pas un renommage.

/** Affichage : première lettre en majuscule (« creche » → « Creche »), le reste tel que saisi. */
export function displayCategory(name: string): string {
  const t = name.trim();
  return t ? t.charAt(0).toLocaleUpperCase("fr-BE") + t.slice(1) : t;
}

// Correspondances fréquentes (anglais, noms collés sans espace, accents manquants) → français
const DICT: Record<string, string> = {
  carpayment: "Mensualité voiture", carloan: "Crédit voiture", carinsurance: "Assurance auto", carfuel: "Carburant", fuel: "Carburant",
  carmaintenance: "Entretien voiture", otherexpenses: "Autres dépenses", other: "Autres", groceries: "Courses", rent: "Loyer",
  salary: "Salaire", bonus: "Prime", utilities: "Énergie", electricity: "Électricité", gas: "Gaz", water: "Eau", phone: "Téléphone",
  mobile: "Téléphone mobile", insurance: "Assurance", healthinsurance: "Assurance santé", health: "Santé", travel: "Voyages",
  holidays: "Vacances", vacation: "Vacances", gifts: "Cadeaux", childcare: "Crèche", creche: "Crèche", daycare: "Crèche",
  subscriptions: "Abonnements", taxes: "Impôts", tax: "Impôts", savings: "Épargne", leisure: "Loisirs", hobbies: "Loisirs",
  clothing: "Vêtements", clothes: "Vêtements", transport: "Transport", publictransport: "Transports en commun", mortgage: "Prêt hypothécaire",
  pets: "Animaux", education: "Éducation", school: "École", sport: "Sport", gym: "Salle de sport", restaurants: "Restaurants",
  eatingout: "Restaurants", household: "Ménage", homeimprovement: "Travaux maison", mariage: "Mariage", wedding: "Mariage",
  income: "Revenus", dividends: "Dividendes", interest: "Intérêts", parking: "Parking", internet: "Internet",
};

const key = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");

/** Suggestion de nom (null si le nom actuel convient). */
export function suggestCategoryName(name: string): string | null {
  const k = key(name);
  const fromDict = DICT[k];
  let s = fromDict ?? null;
  if (!s) {
    // « OtherExpenses » / « other_expenses » → « Other expenses » ; minuscule initiale → majuscule
    const spaced = name.trim().replace(/[_-]+/g, " ").replace(/([a-zà-ÿ])([A-Z])/g, "$1 $2").replace(/\s+/g, " ");
    s = displayCategory(spaced.charAt(0) + spaced.slice(1).toLocaleLowerCase("fr-BE"));
  }
  return s && s !== name ? s : null;
}

export function cleanupSuggestions(categories: { id: string; name: string; group: string }[]) {
  const taken = new Set(categories.map((c) => `${c.group}:${c.name.toLowerCase()}`));
  return categories.flatMap((c) => {
    const to = suggestCategoryName(c.name);
    if (!to || taken.has(`${c.group}:${to.toLowerCase()}`)) return []; // jamais de doublon dans un groupe
    return [{ id: c.id, group: c.group, from: c.name, to }];
  });
}
