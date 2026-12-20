import Nav from "@/components/Nav";
import { BlurProvider } from "@/components/BlurToggle";
import RecurringClient from "@/components/RecurringClient";

export default function RecurrentsPage() {
  return (
    <BlurProvider>
      <Nav />
      <main id="main" className="max-w-6xl mx-auto px-4 py-8">
        <RecurringClient />
      </main>
    </BlurProvider>
  );
}
