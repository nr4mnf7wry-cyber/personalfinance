import Nav from "@/components/Nav";
import { BlurProvider } from "@/components/BlurToggle";
import AnalyseClient from "@/components/AnalyseClient";

export default function AnalysePage() {
  return (
    <BlurProvider>
      <Nav />
      <main id="main" className="max-w-6xl mx-auto px-4 py-8">
        <AnalyseClient />
      </main>
    </BlurProvider>
  );
}
