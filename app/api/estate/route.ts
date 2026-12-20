import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { estateAssetSchema } from "@/lib/schemas/estateSchema";
import { requireUser } from "@/lib/server/api";
import { encrypt, encryptionAvailable } from "@/lib/server/crypto";
import { encryptFields, presentAsset } from "@/lib/server/estate";

export async function GET() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const list = await prisma.estateAsset.findMany({ where: { userId: auth.userId }, include: { beneficiaries: true }, orderBy: [{ kind: "asc" }, { label: "asc" }] }).catch(() => []);
  return NextResponse.json({ encryption: encryptionAvailable(), assets: list.map(presentAsset) });
}

export async function POST(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  if (!encryptionAvailable()) return NextResponse.json({ error: "Chiffrement non configuré : ajoutez FIELD_ENCRYPTION_KEY (voir la documentation) avant d'enregistrer des données de succession." }, { status: 503 });
  const p = estateAssetSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  const { beneficiaries, coOwners, contact, documentLocation, notes, ...rest } = p.data;
  const created = await prisma.estateAsset.create({
    data: { ...rest, userId: auth.userId, ...encryptFields({ coOwners, contact, documentLocation, notes }),
      beneficiaries: { create: (beneficiaries ?? []).map((b) => ({ nameEnc: encrypt(b.name)!, relationEnc: encrypt(b.relation ?? null), sharePct: b.sharePct ?? null, rank: b.rank })) } },
    include: { beneficiaries: true },
  });
  return NextResponse.json(presentAsset(created), { status: 201 });
}
