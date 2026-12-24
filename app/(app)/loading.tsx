import { PageSkeleton } from "@/components/ui/States";

// Pendant le chargement d'une page : le cadre (en-tête, navigation) reste en place, seul le contenu montre
// un squelette — la transition n'attend jamais les données.
export default function Loading() {
  return <div aria-busy="true" aria-live="polite"><span className="sr-only">Chargement…</span><PageSkeleton rows={4} /></div>;
}
