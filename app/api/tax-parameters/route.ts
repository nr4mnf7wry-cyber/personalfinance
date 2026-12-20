import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";

// Paramètres fiscaux (publics, identiques pour tous) — lecture seule
export async function GET() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const list = await prisma.taxParameter.findMany({ orderBy: [{ incomeYear: "desc" }, { key: "asc" }] }).catch(() => []);
  return NextResponse.json(list.map((p: any) => ({ ...p, checkedAt: p.checkedAt ? p.checkedAt.toISOString().slice(0, 10) : null })));
}
