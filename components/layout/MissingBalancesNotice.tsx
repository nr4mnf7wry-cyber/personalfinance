import Link from "next/link";
import { MONTH_SHORT } from "@/lib/budget/categories";

// Épargne = variation des soldes + investi : sans soldes, l'épargne d'un mois est inconnue.
// On le dit explicitement, avec un accès direct pour compléter, plutôt que d'estimer.
export default function MissingBalancesNotice({ missing }: { missing: { year: number; month: number }[] }) {
  if (missing.length === 0) return null;
  const first = missing[0];
  const list = missing.slice(0, 6).map((m) => `${MONTH_SHORT[m.month - 1]} ${m.year}`).join(", ") + (missing.length > 6 ? `… (+${missing.length - 6})` : "");
  return (
    <div role="note" className="statement-status !mt-0">
      <span className="is-warning">
        <Link href={`/input?periode=${first.year}-${String(first.month).padStart(2, "0")}`}>Comptes à compléter : {list}</Link>
      </span>
    </div>
  );
}
