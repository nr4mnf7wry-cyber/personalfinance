import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/api";
import { lifeEventSchema } from "@/lib/server/fplanSchema";
import { fdb } from "@/lib/server/fplanStore";
import { logRouteError } from "@/lib/server/logError";
import { readFailed } from "@/lib/server/readError";

const out = (e: { id: string; date: string; label: string; effects: unknown }) => ({ id: e.id, date: e.date, label: e.label, effects: e.effects });

// Événements de vie du plan (naissance, achat maison…) : GET → LifeEvent[] ; POST { date, label, effects } → LifeEvent
export async function GET() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  try {
    const rows = await fdb.lifeEvent.findMany({ where: { userId: auth.userId }, orderBy: [{ date: "asc" }, { createdAt: "asc" }] });
    return NextResponse.json(rows.map(out));
  } catch (err) {
    return readFailed("/api/fplan/events", err);
  }
}

export async function POST(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const p = lifeEventSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  try {
    if ((await fdb.lifeEvent.count({ where: { userId: auth.userId } })) >= 200) return NextResponse.json({ error: "Trop d'événements" }, { status: 400 });
    return NextResponse.json(out(await fdb.lifeEvent.create({ data: { userId: auth.userId, ...p.data } })));
  } catch (err) {
    logRouteError("/api/fplan/events POST", err);
    return NextResponse.json({ error: "Événement non enregistré. Réessayez dans un instant." }, { status: 500 });
  }
}
