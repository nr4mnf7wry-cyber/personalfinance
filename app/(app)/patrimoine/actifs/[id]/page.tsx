import AssetPage from "@/components/wealth/AssetPage";

export default function ActifPage({ params }: { params: { id: string } }) {
  return <AssetPage id={params.id} />;
}
