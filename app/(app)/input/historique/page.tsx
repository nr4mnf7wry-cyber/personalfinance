import InputHistorique from "@/components/budget/InputHistorique";
import PageHeader from "@/components/ui/PageHeader";
import { msg } from "@/lib/i18n/app";

export default function InputHistoriquePage() {
  return (
    <>
      <PageHeader title={msg("app.input_historique.historique_des_saisies")} />
      <InputHistorique />
    </>
  );
}
