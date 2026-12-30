import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/api";
import { pendingMerge } from "@/lib/server/coupleAccess";
import { mergeAccounts } from "@/lib/server/coupleStore";
import { safeRoute } from "@/lib/server/readError";
import { forgetSpace } from "@/lib/server/space";

export const maxDuration = 60;
const schema = z.object({
  pairs: z.array(z.object({ kind: z.enum(["asset", "loan", "account", "goal", "cost"]), a: z.string().max(200), b: z.string().max(200), same: z.boolean() })).max(500),
  owners: z.record(z.string().max(64), z.string().max(64).nullable()),
});

// POST /api/couple/merge → réunit les deux comptes dans un espace commun (les comptes d'origine restent intacts)
async function postHandler(req: Request) {
  const auth = await requireUser({ personal: true }); if (auth instanceof NextResponse) return auth;
  const p = schema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Choix illisibles" }, { status: 400 });
  const m = await pendingMerge(auth.userId); if (m instanceof NextResponse) return m;
  const ids = new Set(m.members.map((x) => x.id));
  if (Object.values(p.data.owners).some((o) => o !== null && !ids.has(o))) return NextResponse.json({ error: "Membre inconnu" }, { status: 400 });
  const spaceId = await mergeAccounts(m.householdId, m.members, p.data);
  m.members.forEach((x) => forgetSpace(x.id));
  return NextResponse.json({ ok: true, spaceId });
}
export const POST = safeRoute("/api/couple/merge POST", postHandler);
