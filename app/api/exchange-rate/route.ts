import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/api";
import { safeGet } from "@/lib/server/readError";

// GET /api/exchange-rate?from=USD&to=EUR
// Utilise Frankfurter (https://frankfurter.dev) : gratuit, sans clé API, taux de
// change quotidiens de la Banque Centrale Européenne. Mis à jour un jour ouvré sur deux.
async function getHandler(req: Request) {
  const auth = await requireUser({ personal: true }); if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(req.url);
  const from = searchParams.get("from")?.toUpperCase();
  const to = searchParams.get("to")?.toUpperCase() ?? "EUR";
  if (!from) return NextResponse.json({ error: "Paramètre 'from' requis" }, { status: 400 });
  // Code ISO 4217 uniquement : rien d'autre ne part dans l'URL du service tiers
  const ISO = /^[A-Z]{3}$/;
  if (!ISO.test(from) || !ISO.test(to)) return NextResponse.json({ error: "Code devise invalide" }, { status: 400 });

  if (from === to) {
    return NextResponse.json({ from, to, rate: 1, date: null });
  }

  try {
    const res = await fetch(
      `https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(from)}&symbols=${encodeURIComponent(to)}`,
      { next: { revalidate: 3600 } } // cache 1h, le taux ne change qu'une fois par jour ouvré
    );
    if (!res.ok) return NextResponse.json({ error: "Devise inconnue" }, { status: 404 });
    const data = await res.json();
    const rate = data.rates?.[to];
    if (!rate) return NextResponse.json({ error: "Devise inconnue" }, { status: 404 });

    return NextResponse.json({ from, to, rate, date: data.date });
  } catch (e) {
    return NextResponse.json({ error: "Erreur lors de l'appel au service de taux de change" }, { status: 502 });
  }
}
export const GET = safeGet("/api/exchange-rate", getHandler);
