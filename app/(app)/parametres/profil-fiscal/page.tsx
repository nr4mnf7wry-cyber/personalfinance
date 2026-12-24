import { Suspense } from "react";
import TaxProfilePage from "@/components/tax/TaxProfilePage";
import { PageSkeleton } from "@/components/ui/States";

export default function ProfilFiscalPage() {
  return <Suspense fallback={<PageSkeleton rows={6} />}><TaxProfilePage /></Suspense>;
}
