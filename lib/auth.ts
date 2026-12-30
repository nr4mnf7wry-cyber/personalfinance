import bcrypt from "bcryptjs";
import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { clientIp, hitLimit } from "@/lib/loginLimit";
import { prisma } from "@/lib/prisma";
import { dbErrorCode } from "@/lib/server/dbError";
import { logRouteError } from "@/lib/server/logError";

// Empreinte factice (mot de passe aléatoire jeté) : une adresse inconnue coûte le même temps
// de vérification qu'une adresse existante — pas d'énumération des comptes par la durée.
const DUMMY_HASH = "$2a$10$.RQqBOQURGWvnofikGS4uepjhfv95l6SpsIQQdLQoWmC1Dr9tMwHK";

export const authOptions: NextAuthOptions = {
  // Cookie volé utilisable 7 jours au plus (30 par défaut) ; renouvelé une fois par jour d'activité
  session: { strategy: "jwt", maxAge: 7 * 24 * 3600, updateAge: 24 * 3600 },
  pages: {
    signIn: "/login",
  },
  providers: [
    CredentialsProvider({
      name: "Email et mot de passe",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Mot de passe", type: "password" },
      },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials?.password) return null;

        // Compte démo — désactivé par défaut (accès public sinon) ; activable
        // explicitement pour un environnement de test avec ALLOW_DEMO_LOGIN=true.
        if (process.env.ALLOW_DEMO_LOGIN === "true" && credentials.email === "demo@demo.com" && credentials.password === "demo1234") {
          return { id: "demo-user", email: "demo@demo.com", name: "Démo" };
        }

        const email = credentials.email.toLowerCase().trim();
        try {
          // Limitation anti force brute, par adresse e-mail et par IP : la tentative est enregistrée
          // AVANT le comptage (atomique sous requêtes simultanées), effacée en cas de succès.
          const ip = clientIp(req?.headers as Record<string, string> | undefined);
          const byEmail = await hitLimit(prisma, "login", email);
          const byIp = ip ? await hitLimit(prisma, "loginIp", ip) : null;
          if (byEmail.locked || byIp?.locked) throw new Error("TOO_MANY_ATTEMPTS");

          const user = await prisma.user.findUnique({ where: { email } });
          const valid = await bcrypt.compare(credentials.password, user?.passwordHash ?? DUMMY_HASH);
          if (!user || !valid) {
            // purge opportuniste des entrées de plus de 24 h
            prisma.loginAttempt.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 24 * 3600_000) } } }).catch(() => {});
            return null;
          }
          await prisma.loginAttempt.deleteMany({ where: { email } });
          if (byIp) await prisma.loginAttempt.delete({ where: { id: byIp.attemptId } }).catch(() => {});

          return { id: user.id, email: user.email, name: user.name ?? undefined };
        } catch (err) {
          if (err instanceof Error && err.message === "TOO_MANY_ATTEMPTS") throw err;
          // Base de données indisponible : dit comme tel — jamais « mot de passe incorrect » pour une panne
          logRouteError("authentification", err);
          throw new Error(`SERVICE_UNAVAILABLE:${dbErrorCode(err)}`); // code technique seulement (ex. P2037)
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) token.id = (user as any).id;
      return token;
    },
    async session({ session, token }) {
      if (session.user) (session.user as any).id = token.id;
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};
