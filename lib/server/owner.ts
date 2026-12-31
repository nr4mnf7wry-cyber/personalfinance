// Compte à deux : à qui appartient une ligne (bien, prêt, compte, placement, revenu, objectif).
import { NextResponse } from "next/server";
import { norm } from "@/lib/couple/dataset";
import { withName, type Owner } from "@/lib/couple/names";
import { prisma } from "@/lib/prisma";
import type { Auth } from "@/lib/server/api";

/**
 * Propriétaire envoyé par un formulaire. Compte seul : ignoré (undefined). Compte à deux : un membre ou null (au couple) ;
 * inconnu, ou absent quand il est obligatoire → réponse 400.
 */
export function ownerInput(auth: Pick<Auth, "couple">, value: Owner | undefined, required = false): Owner | undefined | NextResponse {
  if (!auth.couple) return undefined;
  if (value === undefined) return required ? NextResponse.json({ error: "Indiquez à qui cela appartient" }, { status: 400 }) : undefined;
  return value === null || auth.couple.some((m) => m.id === value) ? value : NextResponse.json({ error: "Membre inconnu" }, { status: 400 });
}
/** Champ Prisma à ajouter à une écriture (rien pour un compte seul). */
export const ownerData = (owner: Owner | undefined) => (owner === undefined ? {} : { ownerId: owner });

/** Compte à deux : « Salaire » existe déjà chez l'autre → « Salaire Camille » (deux revenus ne partagent jamais un nom). */
export async function freeName(auth: Pick<Auth, "couple" | "userId">, group: string, name: string, owner: Owner | undefined, selfId?: string): Promise<string> {
  const member = auth.couple?.find((m) => m.id === owner);
  if (!member || group !== "revenus") return name;
  const taken = await prisma.category.findFirst({ where: { userId: auth.userId, group, name, ...(selfId ? { id: { not: selfId } } : {}) }, select: { ownerId: true } });
  return taken && taken.ownerId !== member.id ? withName(name, member.name) : name;
}

/** Catégorie du même groupe portant déjà ce nom (casse, accents et espaces ignorés). Archivée : le nom est libre, sauf au caractère près. */
export async function sameName(userId: string, group: string, name: string, selfId?: string): Promise<{ id: string; name: string } | null> {
  const list = await prisma.category.findMany({ where: { userId, group, ...(selfId ? { id: { not: selfId } } : {}) }, select: { id: true, name: true, archived: true } });
  return list.find((c) => c.name === name) ?? list.find((c) => !c.archived && norm(c.name) === norm(name)) ?? null;
}
