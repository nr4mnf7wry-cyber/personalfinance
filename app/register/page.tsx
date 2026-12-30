"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useState } from "react";
import { BrandMark, Wordmark } from "@/components/layout/Brand";
import { fieldBase } from "@/components/ui/Field";
import { sendJson } from "@/lib/api";
import { msg } from "@/lib/i18n/app";


export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await sendJson("/api/register", "POST", { name, email, password });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Erreur lors de l'inscription");
        return;
      }

      const signInRes = await signIn("credentials", { email, password, redirect: false });
      if (signInRes?.error) {
        router.push("/login");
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
        <h1 className="text-xl font-semibold">{msg("app.register.creer_un_compte")}</h1>
        {error && <p className="text-sm text-negative">{error}</p>}
        <div className="space-y-1">
          <label htmlFor="f1" className="text-sm text-gray-600">{msg("app.debtsClient.nom")}</label>
          <input
            id="f1"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={`${fieldBase} w-full px-3 py-2`}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="f2" className="text-sm text-gray-600">{msg("app.register.email")}</label>
          <input
            id="f2"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={`${fieldBase} w-full px-3 py-2`}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="f3" className="text-sm text-gray-600">{msg("app.register.mot_de_passe_8")}</label>
          <input
            id="f3"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={`${fieldBase} w-full px-3 py-2`}
          />
        </div>
        <button
          disabled={loading}
          className="w-full bg-accent-strong text-canvas rounded-lg py-2 font-medium disabled:opacity-50"
        >
          {loading ? "Création..." : "Créer mon compte"}
        </button>
        <p className="text-sm text-gray-600 text-center">
          Déjà un compte ? <Link href="/login" className="text-accent-strong">{msg("app.register.se_connecter")}</Link>
        </p>
      </form>
    </main>
  );
}
