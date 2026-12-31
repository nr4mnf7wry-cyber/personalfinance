import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/api";
import { ensurePreview } from "@/lib/server/couplePreview";
import { safeRoute } from "@/lib/server/readError";

export const maxDuration = 60;
// POST /api/couple/apercu → prépare l'aperçu à deux d'une fusion prévue plus tard (les comptes d'origine ne changent pas)
async function postHandler() {
  const auth = await requireUser({ personal: true }); if (auth instanceof NextResponse) return auth;
  const r = await ensurePreview(auth.userId);
  return r ? NextResponse.json(r) : NextResponse.json({ error: "Aucune fusion n'est prévue" }, { status: 409 });
}
export const POST = safeRoute("/api/couple/apercu POST", postHandler);
