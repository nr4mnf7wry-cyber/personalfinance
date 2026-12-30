import LoanPage from "@/components/wealth/LoanPage";

export default function PretPage({ params }: { params: { id: string } }) {
  return <LoanPage id={params.id} />;
}
