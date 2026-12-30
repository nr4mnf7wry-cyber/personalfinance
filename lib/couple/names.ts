// Compte à deux : noms des membres et des revenus. « Salaire Camille » s'affiche « Salaire » sous le prénom de Camille.
export type Member = { id: string; name: string };
/** Propriétaire d'une ligne : identifiant d'un membre, ou null = au couple. */
export type Owner = string | null;

/** Prénom affiché : premier mot du nom, sinon la partie gauche de l'adresse. */
export function firstName(u: { name?: string | null; email?: string | null }): string {
  const n = (u.name ?? "").trim().split(/\s+/)[0];
  if (n) return n;
  const local = (u.email ?? "").split("@")[0].split(/[._-]/)[0];
  return local ? local[0].toUpperCase() + local.slice(1) : "?";
}
/** Deux prénoms identiques : on ajoute un rang, sinon impossible de les distinguer. */
export function distinctNames(users: { id: string; name?: string | null; email?: string | null }[]): Member[] {
  const seen = new Map<string, number>();
  return users.map((u) => { const n = firstName(u); const k = (seen.get(n) ?? 0) + 1; seen.set(n, k); return { id: u.id, name: k > 1 ? `${n} ${k}` : n }; });
}
export const withName = (category: string, member: string) => `${category} ${member}`;
/** Nom d'un revenu sans le prénom ajouté pour le distinguer de celui du partenaire. */
export function shortRevenue(category: string, member: string | null | undefined): string {
  const suffix = member ? ` ${member}` : "";
  return suffix && category.length > suffix.length && category.endsWith(suffix) ? category.slice(0, -suffix.length) : category;
}
