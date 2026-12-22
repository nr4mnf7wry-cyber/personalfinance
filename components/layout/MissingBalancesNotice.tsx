import Link from "next/link";
import { MONTH_SHORT } from "@/lib/budget/categories";
import { msg } from "@/lib/i18n/layout";

// Épargne = variation des soldes + investi : sans soldes, l'épargne d'un mois est inconnue.
// On le dit explicitement, avec un accès direct pour compléter, plutôt que d'estimer.
export default function MissingBalancesNotice({ missing }: { missing: { year: number; month: number }[] }) {
  if (missing.length === 0) return null;
  const first = missing[0];
  const list = missing.slice(0, 6).map((m) => `${MONTH_SHORT[m.month - 1]} ${m.year}`).join(", ") + (missing.length > 6 ? `… (+${missing.length - 6})` : "");
  return (
    <div role="note" className="flex flex-wrap items-center justify-between gap-3 border border-warning-line bg-warning-soft rounded-lg px-4 py-3 text-sm text-warning">
      <p>
        <strong>{missing.length} mois sans solde</strong> ({list}) : épargne inconnue, exclus des moyennes.
      </p>
      <Link href={`/input?periode=${first.year}-${String(first.month).padStart(2, "0")}`} className="underline underline-offset-2 font-medium whitespace-nowrap">
        {msg("layout.missingBalancesNotice.completer_les_soldes")}
      </Link>
    </div>
  );
}
