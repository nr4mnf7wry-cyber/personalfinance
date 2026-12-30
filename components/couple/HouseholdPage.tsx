"use client";
// Paramètres › Ménage : le compte à deux d'abord ; le partage module par module (sans fusion) reste disponible dessous.
import { useState } from "react";
import CoupleSettings, { type CoupleState } from "@/components/couple/CoupleSettings";
import HouseholdSettings from "@/components/settings/HouseholdSettings";
import PageHeader from "@/components/ui/PageHeader";

export default function HouseholdPage() {
  const [s, setS] = useState<CoupleState | null>(null);
  const pending = !!s?.household?.requestedBy;
  return (
    <div className="space-y-8">
      <PageHeader title={s?.members ? "Compte à deux" : "Ménage"} />
      <CoupleSettings onChange={setS} />
      {s && !s.members && !pending && <details><summary className="cursor-pointer text-small text-muted">Partager sans fusionner</summary><div className="mt-4"><HouseholdSettings /></div></details>}
    </div>
  );
}
