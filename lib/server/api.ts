import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

/** Utilisateur connecté, ou réponse 401 à renvoyer telle quelle. Seul point d'authentification des routes API. */
export async function requireUser(): Promise<{ userId: string; email: string | null } | NextResponse> {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  return { userId: (session.user as { id: string }).id, email: session.user.email ?? null };
}
