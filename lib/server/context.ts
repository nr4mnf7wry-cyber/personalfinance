// Contexte d'une requête API : qui agit, dans quel espace (compte seul ou à deux), avec quelle vue. Ouvert par les
// enveloppes safeRoute / safeGet, rempli par requireUser, lu par le client Prisma (vue par personne, historique).
import { AsyncLocalStorage } from "node:async_hooks";
import type { ViewContext } from "@/lib/couple/viewRows";

export type Change = { f: string; from: unknown; to: unknown; t: string };
export type LogEntry = { model: string; recordId: string | null; action: "create" | "update" | "delete" | "auto"; label: string; changes: Change[] };
export type RequestState = {
  req: Request | null; actorId: string | null; spaceId: string | null;
  /** premier mois commun du compte à deux (AAAA-MM) */
  from: string | null;
  /** membre dont on regarde les chiffres séparément (null = les deux ensemble) */
  view: { id: string; name: string } | null; viewContext: Promise<ViewContext> | null; viewDated: Promise<unknown> | null;
  log: LogEntry[];
  /** lignes reportées du mois précédent sans que personne ne les ait saisies (« groupe|catégorie ») */
  carried?: Set<string>;
  /** le navigateur ne connaît pas (encore) le bon compte à deux : identifiant du bon, « - » pour un compte seul */
  spaceChanged?: string;
};
// Une seule instance par serveur : chaque route est empaquetée à part, mais le client Prisma est partagé entre elles
const shared = globalThis as unknown as { __requestState?: AsyncLocalStorage<RequestState> };
const als = (shared.__requestState ??= new AsyncLocalStorage<RequestState>());
export const currentRequest = () => als.getStore() ?? null;
export function runRequest<T>(req: unknown, run: () => Promise<T>): Promise<T> {
  return als.run({ req: req && typeof req === "object" && "headers" in req && "method" in req ? (req as Request) : null, actorId: null, spaceId: null, from: null, view: null, viewContext: null, viewDated: null, log: [] }, run);
}
