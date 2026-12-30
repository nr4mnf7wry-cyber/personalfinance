import { NextResponse } from "next/server";
import { z } from "zod";
import { suggestPairs } from "@/lib/couple/dataset";
import { prisma, prismaBase } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { currentYm, pendingMerge } from "@/lib/server/coupleAccess";
import { mergeAccounts, pairKey, readDataset } from "@/lib/server/coupleStore";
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
  // Date future : les réponses sont gardées, chacun reste dans son compte jusque-là
  if (m.from > currentYm()) {
    const seen = suggestPairs(await readDataset(prismaBase, m.sources[0]), await readDataset(prismaBase, m.sources[1])).map(pairKey);
    await prisma.household.update({ where: { id: m.householdId }, data: { mergeFrom: m.from, mergeConfirmedBy: auth.userId, mergeChoices: { ...p.data, seen } } });
    return NextResponse.json({ ok: true, scheduled: m.from });
  }
  const spaceId = await mergeAccounts(m.householdId, m.members, p.data, m.from);
  m.members.forEach((x) => forgetSpace(x.id));
  return NextResponse.json({ ok: true, spaceId });
}
export const POST = safeRoute("/api/couple/merge POST", postHandler);
