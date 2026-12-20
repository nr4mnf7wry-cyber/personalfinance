import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { isLocked, WINDOW_MS } from "@/lib/loginLimit";

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt" },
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
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        // Compte démo — désactivé par défaut (accès public sinon) ; activable
        // explicitement pour un environnement de test avec ALLOW_DEMO_LOGIN=true.
        if (process.env.ALLOW_DEMO_LOGIN === "true" && credentials.email === "demo@demo.com" && credentials.password === "demo1234") {
          return { id: "demo-user", email: "demo@demo.com", name: "Démo" };
        }

        const email = credentials.email.toLowerCase().trim();
        try {
          // Limitation anti force brute (par adresse e-mail)
          const recent = await prisma.loginAttempt.findMany({
            where: { email, createdAt: { gte: new Date(Date.now() - WINDOW_MS) } },
            select: { createdAt: true },
          });
          if (isLocked(recent.map((r: { createdAt: Date }) => r.createdAt))) {
            throw new Error("TOO_MANY_ATTEMPTS");
          }

          const user = await prisma.user.findUnique({ where: { email } });
          const valid = user ? await bcrypt.compare(credentials.password, user.passwordHash) : false;
          if (!user || !valid) {
            await prisma.loginAttempt.create({ data: { email } });
            // purge opportuniste des entrées de plus de 24 h
            prisma.loginAttempt.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 24 * 3600_000) } } }).catch(() => {});
            return null;
          }
          await prisma.loginAttempt.deleteMany({ where: { email } });

          return { id: user.id, email: user.email, name: user.name ?? undefined };
        } catch (err) {
          if (err instanceof Error && err.message === "TOO_MANY_ATTEMPTS") throw err;
          // Base de données indisponible — évite un crash 500 silencieux côté client
          console.error("Erreur DB pendant l'authentification:", err);
          return null;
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
