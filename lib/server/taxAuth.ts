import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { encryptionAvailable } from "@/lib/server/crypto";

// Données fiscales : strictement personnelles (jamais partagées avec le foyer), toujours chiffrées.
export async function taxUser(): Promise<{ userId: string } | NextResponse> {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  return { userId: (session.user as any).id as string };
}
export const NO_KEY = () => NextResponse.json({ error: "Chiffrement non configuré : ajoutez FIELD_ENCRYPTION_KEY avant d'enregistrer des données fiscales." }, { status: 503 });
export const yearOf = (v: string | null) => { const y = Number(v); return Number.isInteger(y) && y >= 2020 && y <= 2100 ? y : null; };
export { encryptionAvailable };
