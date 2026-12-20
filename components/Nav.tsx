"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import clsx from "clsx";
import NavItem, { NavItem as NavItemType } from "@/components/NavItem";
import { BlurToggleButton } from "@/components/BlurToggle";

const viewLinks: NavItemType[] = [
  { href: "/dashboard", label: "Vue d'ensemble" },
  { href: "/explorer", label: "Explorer" },
  { href: "/budget", label: "Budget" },
  {
    href: "/patrimoine", label: "Patrimoine",
    subtabs: [
      { href: "/patrimoine", label: "Ensemble" },
      { href: "/patrimoine/comptes", label: "Comptes" },
      { href: "/patrimoine/investissements", label: "Investissements" },
      { href: "/patrimoine/dettes", label: "Dettes" },
    ],
  },
  {
    href: "/projeter", label: "Projeter",
    subtabs: [
      { href: "/projeter", label: "Objectifs" },
      { href: "/projeter/simulateur", label: "Simulateur" },
    ],
  },
];

export default function Nav() {
  const pathname = usePathname();
  const onInputPage = pathname?.startsWith("/input");
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    fetch("/api/admin/is-admin").then((r) => r.json()).then((d) => setIsAdmin(!!d.isAdmin)).catch(() => {});
  }, []);

  return (
    <nav aria-label="Navigation principale" className="bg-white shadow-[0_1px_3px_rgba(18,35,63,0.06)] relative z-10">
      <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
        <div className="flex items-center gap-6">
          <span className="font-semibold hidden md:flex items-center gap-2 tracking-tight">
            <span className="w-2 h-2 rounded-full bg-accent inline-block" />
            Budget & Patrimoine
          </span>
          <div className="flex gap-3 sm:gap-5">
            {viewLinks.map((item) => <NavItem key={item.href} item={item} />)}
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Saisie : volontairement à part — c'est une action, pas une page de consultation */}
          <Link
            href="/input"
            className={clsx(
              "text-sm px-3 py-1.5 rounded-lg border font-medium flex items-center gap-1.5 transition-colors",
              onInputPage
                ? "bg-accent text-white border-accent"
                : "border-accent text-accent hover:bg-[#F5F0E6]"
            )}
          >
            <span>+</span> Saisie
          </Link>
          <div className="w-px h-5 bg-gray-200" />
          {isAdmin && (
            <Link href="/admin" className="text-sm text-gray-500 hover:text-gray-800">
              Admin
            </Link>
          )}
          <Link href="/parametres" className="text-sm text-gray-500 hover:text-gray-800">
            Paramètres
          </Link>
          <button
            onClick={() => signOut({ callbackUrl: "/login" })}
            className="text-sm text-gray-500 hover:text-gray-800"
          >
            Déconnexion
          </button>
          <div className="w-px h-5 bg-gray-200" />
          <BlurToggleButton />
        </div>
      </div>
    </nav>
  );
}
