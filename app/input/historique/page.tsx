import Nav from "@/components/Nav";
import { BlurProvider } from "@/components/BlurToggle";
import InputHistorique from "@/components/InputHistorique";

export default function InputHistoriquePage() {
  return (
    <BlurProvider>
      <Nav />
      <main id="main" className="max-w-6xl mx-auto px-4 py-8">
        <InputHistorique />
      </main>
    </BlurProvider>
  );
}
