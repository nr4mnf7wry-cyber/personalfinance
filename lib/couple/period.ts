// Compte à deux : premier mois commun (« AAAA-MM »). Avant ce mois, chacun garde ses chiffres ; à partir de ce mois, le
// commun compte pour moitié chez chacun. Un solde ou un bien daté de la veille au soir est déjà l'état d'ouverture du
// premier mois commun : la part change à la dernière fin de mois d'avant (openingDay), les revenus et dépenses au 1er.
const pad = (n: number) => String(n).padStart(2, "0");
export const ymKey = (r: { year: number; month: number }) => `${r.year}-${pad(r.month)}`;
export const isYm = (s: unknown): s is string => typeof s === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(s);
export const prevYm = (ym: string) => { const [y, m] = ym.split("-").map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`; };
export const nextYm = (ym: string) => { const [y, m] = ym.split("-").map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`; };
/** Dernier jour du mois qui précède (AAAA-MM-JJ) : première date où la nouvelle part s'applique à ce qui est détenu. */
export const openingDay = (ym: string) => { const p = prevYm(ym); const [y, m] = p.split("-").map(Number); return `${p}-${pad(new Date(y, m, 0).getDate())}`; };
export const dayText = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** « mars 2026 » */
export const ymLabel = (ym: string) => { const [y, m] = ym.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleDateString("fr-BE", { month: "long", year: "numeric" }); };
