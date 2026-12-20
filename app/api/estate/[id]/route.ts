import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { estateAssetSchema } from "@/lib/estateSchema";
import { encrypt, encryptionAvailable } from "@/lib/server/crypto";
import { encryptFields, presentAsset } from "@/lib/server/estate";

async function own(id: string, userId: string) {
  const a = await prisma.estateAsset.findUnique({ where: { id } });
  return a && a.userId === userId ? a : null;
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  if (!(await own(params.id, (session.user as any).id))) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  if (!encryptionAvailable()) return NextResponse.json({ error: "Chiffrement non configuré." }, { status: 503 });
  const p = estateAssetSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  const { beneficiaries, coOwners, contact, documentLocation, notes, ...rest } = p.data;
  const updated = await prisma.$transaction(async (tx: any) => {
    if (beneficiaries) {
      await tx.beneficiary.deleteMany({ where: { estateAssetId: params.id } });
      for (const b of beneficiaries) await tx.beneficiary.create({ data: { estateAssetId: params.id, nameEnc: encrypt(b.name)!, relationEnc: encrypt(b.relation ?? null), sharePct: b.sharePct ?? null, rank: b.rank } });
    }
    return tx.estateAsset.update({ where: { id: params.id }, data: { ...rest, ...encryptFields({ coOwners, contact, documentLocation, notes }) }, include: { beneficiaries: true } });
  });
  return NextResponse.json(presentAsset(updated));
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  if (!(await own(params.id, (session.user as any).id))) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  await prisma.estateAsset.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
