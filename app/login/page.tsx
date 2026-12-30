"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useState } from "react";
import { BrandMark, Wordmark } from "@/components/layout/Brand";
import { fieldBase } from "@/components/ui/Field";
import { codeLabel } from "@/lib/api";
import { msg } from "@/lib/i18n/app";


export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await signIn("credentials", { email, password, redirect: false });
      if (res?.error) {
        setError(res.error === "TOO_MANY_ATTEMPTS"
          ? "Trop de tentatives échouées. Réessayez dans 15 minutes."
          : res.error.startsWith("SERVICE_UNAVAILABLE")
            ? `Base de données indisponible. Votre mot de passe n'est pas en cause : réessayez dans un instant. (détail : ${codeLabel(res.error.split(":")[1])})`
            : "Email ou mot de passe incorrect");
        return;
      }
      router.push("/dashboard");
    } catch (err) {
      setError("Erreur serveur — réessaie dans un instant");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main id="main" className="hero on-navy !rounded-none min-h-screen flex flex-col items-center justify-center gap-8 px-4">
      <div className="flex items-center gap-3"><BrandMark size={40} /><Wordmark className="!text-[1.75rem]" /></div>
      <form onSubmit={handleSubmit} className="card fade-in w-full max-w-sm p-8 space-y-4">
        <h1 className="text-xl font-semibold">{msg("app.login.connexion")}</h1>
        {error && <p role="alert" className="text-sm text-negative">{error}</p>}
        <div className="space-y-1">
          <label htmlFor="f1" className="text-sm text-gray-600">{msg("app.register.email")}</label>
          <input
            id="f1"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={`${fieldBase} w-full px-3 py-2`}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="f2" className="text-sm text-gray-600">{msg("app.login.mot_de_passe")}</label>
          <input
            id="f2"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={`${fieldBase} w-full px-3 py-2`}
          />
        </div>
        <button
          disabled={loading}
          className="w-full bg-accent-strong text-canvas rounded-lg py-2 font-medium disabled:opacity-50"
        >
          {loading ? "Connexion..." : "Se connecter"}
        </button>
        <p className="text-sm text-gray-600 text-center">
          Pas de compte ? <Link href="/register" className="text-accent-strong">{msg("app.register.creer_un_compte")}</Link>
        </p>
      </form>
    </main>
  );
}
