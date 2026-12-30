import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { readFailed, safeGet } from "@/lib/server/readError";

// Paramètres fiscaux (publics, identiques pour tous) — lecture seule
async function getHandler() {
  const auth = await requireUser({ personal: true }); if (auth instanceof NextResponse) return auth;
  try {
    const list = await prisma.taxParameter.findMany({ orderBy: [{ incomeYear: "desc" }, { key: "asc" }] });
    return NextResponse.json(list.map((p: any) => ({ ...p, checkedAt: p.checkedAt ? p.checkedAt.toISOString().slice(0, 10) : null })));
  } catch (err) {
    return readFailed("/api/tax-parameters", err, "Paramètres fiscaux indisponibles (erreur de lecture). Ce n'est pas un paramètre absent : réessayez dans un instant.");
  }
}
export const GET = safeGet("/api/tax-parameters", getHandler);
