import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { encryptionAvailable, openInterest, sealInterest, sortInterest, type InterestView } from "@/lib/server/interestStore";
import { logRouteError } from "@/lib/server/logError";
import { readFailed, safeGet, safeRoute } from "@/lib/server/readError";
import { NO_KEY } from "@/lib/server/taxAuth";

// Champs ajoutés par la migration 20261225000000_interest_encrypted (dataEnc, colonnes en clair
// rendues facultatives) : absents du client Prisma tant qu'il n'est pas régénéré.
const table = () => prisma.interestIncome as any;

async function getHandler() {
  const auth = await requireUser({ personal: true }); if (auth instanceof NextResponse) return auth;
  let rows: any[];
  try { rows = await table().findMany({ where: { userId: auth.userId } }); }
  catch (err) { return readFailed("/api/interest", err, "Lecture des intérêts impossible."); }
  const out: InterestView[] = [];
  const canSeal = encryptionAvailable();
  for (const r of rows) {
    const v = openInterest(r);
    // Ligne chiffrée illisible (clé absente ou changée) : erreur explicite, jamais une liste incomplète présentée comme complète
    if (!v) return NextResponse.json({ error: "Intérêts chiffrés illisibles : clé de chiffrement indisponible." }, { status: 500 });
    out.push(v);
    // Migration paresseuse : chiffrer puis vider les colonnes en clair (une seule fois par ligne)
    if (!r.dataEnc && canSeal) {
      await table().updateMany({ where: { id: r.id, userId: auth.userId, dataEnc: null }, data: sealInterest(auth.userId, r.incomeYear, v) })
        .catch((err: unknown) => logRouteError("/api/interest chiffrement", err));
    }
  }
  return NextResponse.json(out.sort(sortInterest));
}

const schema = z.object({
  incomeYear: z.number().int().min(2000).max(2100),
  institution: z.string().min(1).max(80),
  accountLabel: z.string().max(80).optional().nullable(),
  isRegulated: z.boolean().default(true),
  holder: z.string().min(1).max(60).default("Moi"),
  grossInterest: z.number().min(0),
  withholdingTax: z.number().min(0).default(0),
});

// Données fiscales : jamais enregistrées en clair (refus sans clé, comme le profil fiscal)
async function postHandler(req: Request) {
  const auth = await requireUser({ personal: true }); if (auth instanceof NextResponse) return auth;
  if (!encryptionAvailable()) return NO_KEY();
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const { incomeYear, isRegulated, ...plain } = parsed.data;
  const p = { ...plain, accountLabel: plain.accountLabel ?? null };
  const created = await table().create({ data: { userId: auth.userId, incomeYear, isRegulated, ...sealInterest(auth.userId, incomeYear, p) } });
  return NextResponse.json({ id: created.id, incomeYear, isRegulated, createdAt: created.createdAt, ...p }, { status: 201 });
}
export const POST = safeRoute("/api/interest POST", postHandler);
export const GET = safeGet("/api/interest", getHandler);
