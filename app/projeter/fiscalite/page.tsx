import { Suspense } from "react";
import AppShell from "@/components/layout/AppShell";
import TaxSheet from "@/components/tax/TaxSheet";
import { PageSkeleton } from "@/components/ui/States";

export default function FiscalitePage() {
  return (
    <AppShell>
      <Suspense fallback={<PageSkeleton rows={6} />}><TaxSheet /></Suspense>
    </AppShell>
  );
}
