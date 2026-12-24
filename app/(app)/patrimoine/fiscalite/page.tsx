import { Suspense } from "react";
import TaxSheet from "@/components/tax/TaxSheet";
import { PageSkeleton } from "@/components/ui/States";

export default function FiscalitePage() {
  return <Suspense fallback={<PageSkeleton rows={6} />}><TaxSheet /></Suspense>;
}
