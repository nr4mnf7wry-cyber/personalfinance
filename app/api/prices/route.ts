import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/api";
import { safeGet } from "@/lib/server/readError";
import { readHistories } from "./histories";

// GET /api/prices -> historique de prix enregistré (sans appel externe). Sert de repli quand la mise à jour
// (/api/prices/refresh) échoue : les derniers cours connus restent affichés.
async function getHandler() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  try {
    return NextResponse.json({ histories: await readHistories(auth.userId) });
  } catch {
    console.error("Erreur DB /api/prices GET");
    return NextResponse.json({ error: "Lecture des cours impossible" }, { status: 500 });
  }
}
export const GET = safeGet("/api/prices", getHandler);
