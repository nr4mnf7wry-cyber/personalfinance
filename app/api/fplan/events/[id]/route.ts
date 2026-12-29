import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/api";
import { lifeEventSchema } from "@/lib/server/fplanSchema";
import { fdb } from "@/lib/server/fplanStore";
import { logRouteError } from "@/lib/server/logError";

const NOT_FOUND = () => NextResponse.json({ error: "Événement introuvable" }, { status: 404 });
const patchSchema = lifeEventSchema.partial();

// PATCH { date?, label?, effects? } / DELETE : uniquement sur un événement de l'utilisateur connecté.
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const p = patchSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  try {
    const own = await fdb.lifeEvent.findFirst({ where: { id: params.id, userId: auth.userId } });
    if (!own) return NOT_FOUND();
    const e = await fdb.lifeEvent.update({ where: { id: own.id }, data: p.data });
    return NextResponse.json({ id: e.id, date: e.date, label: e.label, effects: e.effects });
  } catch (err) {
    logRouteError("/api/fplan/events PATCH", err);
    return NextResponse.json({ error: "Événement non modifié. Réessayez dans un instant." }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  try {
    const r = await fdb.lifeEvent.deleteMany({ where: { id: params.id, userId: auth.userId } });
    return r.count ? NextResponse.json({ ok: true }) : NOT_FOUND();
  } catch (err) {
    logRouteError("/api/fplan/events DELETE", err);
    return NextResponse.json({ error: "Événement non supprimé. Réessayez dans un instant." }, { status: 500 });
  }
}
