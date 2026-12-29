import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isReservedEmail } from "@/lib/admin";
import { clientIp, hitLimit } from "@/lib/loginLimit";
import { prisma } from "@/lib/prisma";
import { safeRoute } from "@/lib/server/readError";

const schema = z.object({
  name: z.string().min(1).max(200).optional(),
  email: z.string().email().max(254),
  password: z.string().min(8, "8 caractères minimum").max(200),
});

// Même réponse pour une adresse déjà utilisée ou réservée (pas d'énumération des comptes)
const REFUSED = () => NextResponse.json({ error: "Inscription impossible avec cette adresse." }, { status: 400 });

async function postHandler(req: Request) {
  const ip = clientIp(req.headers);
  if (ip && (await hitLimit(prisma, "register", ip)).locked) {
    return NextResponse.json({ error: "Trop de tentatives — réessaie plus tard" }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  const { name, password } = parsed.data;
  const email = parsed.data.email.toLowerCase().trim();
  if (isReservedEmail(email)) return REFUSED();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return REFUSED();

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: { name, email, passwordHash },
  });

  return NextResponse.json({ id: user.id, email: user.email }, { status: 201 });
}
export const POST = safeRoute("/api/register POST", postHandler);
