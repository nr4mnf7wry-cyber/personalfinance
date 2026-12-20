import Nav from "@/components/Nav";
import { BlurProvider } from "@/components/BlurToggle";
import BudgetClient from "@/components/BudgetClient";

export default function BudgetPage() {
  return (
    <BlurProvider>
      <Nav />
      <main id="main" className="max-w-6xl mx-auto px-4 py-8">
        <BudgetClient />
      </main>
    </BlurProvider>
  );
}
