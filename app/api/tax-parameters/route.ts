import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// Paramètres fiscaux (publics, identiques pour tous) — lecture seule
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const list = await prisma.taxParameter.findMany({ orderBy: [{ incomeYear: "desc" }, { key: "asc" }] }).catch(() => []);
  return NextResponse.json(list.map((p: any) => ({ ...p, checkedAt: p.checkedAt ? p.checkedAt.toISOString().slice(0, 10) : null })));
}
