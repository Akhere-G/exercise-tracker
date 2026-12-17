import EmptyState from "@/src/components/EmptyState";
import ErrorState from "@/src/components/ErrorState";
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
      <BodyWeightForm />
      {!response.success ? (
        <ErrorState title="Could not load your weigh-ins" />
      ) : weights.length === 0 ? (
        <EmptyState
          title="No weigh-ins yet"
          description="Log your first weigh-in above to start your trend."
        />
      ) : (
        <>
          <BodyWeightChart weights={weights} />
          <BodyWeightList weights={weights} />
        </>
      )}
    </div>
  );
}
