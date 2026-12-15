import PageHeader from "@/src/components/PageHeader";
import ProgressNav from "@/src/components/ProgressNav";
import { getBodyWeights } from "@/src/features/body/queries";
import BodyWeightChart from "@/src/features/body/components/BodyWeightChart";
import BodyWeightForm from "@/src/features/body/components/BodyWeightForm";
import BodyWeightList from "@/src/features/body/components/BodyWeightList";

export default async function BodyPage() {
  const response = await getBodyWeights();
  const weights = response.success ? response.data : [];

  return (
    <div className="page flex flex-col gap-6">
      <div>
        <PageHeader title="Progress" />
        <ProgressNav />
      </div>
      {!response.success && (
        <p className="text-destructive">{response.error}</p>
      )}
      <BodyWeightForm />
      <BodyWeightChart weights={weights} />
      <BodyWeightList weights={weights} />
    </div>
  );
}
