import InputHistorique from "@/components/budget/InputHistorique";
import AppShell from "@/components/layout/AppShell";
import { msg } from "@/lib/i18n/app";

export default function InputHistoriquePage() {
  return (
    <AppShell title={msg("app.input_historique.historique_des_saisies")}>
        <InputHistorique />
      </AppShell>
  );
}
