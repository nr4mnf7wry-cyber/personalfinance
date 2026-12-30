import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { safeGet, safeRoute } from "@/lib/server/readError";
import { SHARING_MODULES } from "@/lib/sharing";

// GET /api/household/sharing -> mes paramètres de partage, avec valeur par défaut
// (false = privé) pour les modules que je n'ai pas encore configurés explicitement
async function getHandler() {
  const auth = await requireUser({ personal: true }); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const settings = await prisma.sharingSetting.findMany({ where: { userId } });
  const map = new Map(settings.map((s) => [s.module, s.visible]));

  const result = SHARING_MODULES.map((m) => ({ module: m, visible: map.get(m) ?? false }));
  return NextResponse.json(result);
}

const schema = z.object({
  module: z.enum(SHARING_MODULES),
  visible: z.boolean(),
});

// PATCH /api/household/sharing -> change la visibilité d'UN module pour l'utilisateur courant
// (toujours soi-même : impossible de modifier le paramètre d'un autre membre)
async function patchHandler(req: Request) {
  const auth = await requireUser({ personal: true }); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const { module: mod, visible } = parsed.data;

  const setting = await prisma.sharingSetting.upsert({
    where: { userId_module: { userId, module: mod } },
    update: { visible },
    create: { userId, module: mod, visible },
  });

  return NextResponse.json(setting);
}

export const GET = safeGet("/api/household/sharing", getHandler);
export const PATCH = safeRoute("/api/household/sharing PATCH", patchHandler);
