import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { estateAssetSchema } from "@/lib/estateSchema";
import { encrypt, encryptionAvailable } from "@/lib/server/crypto";
import { encryptFields, presentAsset } from "@/lib/server/estate";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const list = await prisma.estateAsset.findMany({ where: { userId: (session.user as any).id }, include: { beneficiaries: true }, orderBy: [{ kind: "asc" }, { label: "asc" }] }).catch(() => []);
  return NextResponse.json({ encryption: encryptionAvailable(), assets: list.map(presentAsset) });
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  if (!encryptionAvailable()) return NextResponse.json({ error: "Chiffrement non configuré : ajoutez FIELD_ENCRYPTION_KEY (voir la documentation) avant d'enregistrer des données de succession." }, { status: 503 });
  const p = estateAssetSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  const { beneficiaries, coOwners, contact, documentLocation, notes, ...rest } = p.data;
  const created = await prisma.estateAsset.create({
    data: { ...rest, userId: (session.user as any).id, ...encryptFields({ coOwners, contact, documentLocation, notes }),
      beneficiaries: { create: (beneficiaries ?? []).map((b) => ({ nameEnc: encrypt(b.name)!, relationEnc: encrypt(b.relation ?? null), sharePct: b.sharePct ?? null, rank: b.rank })) } },
    include: { beneficiaries: true },
  });
  return NextResponse.json(presentAsset(created), { status: 201 });
}
