import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/src/components/card";
import NewPlanForm from "@/src/features/plans/components/NewPlanForm";
import { getProfile } from "@/src/features/profile/queries";

export default async function NewPlanPage() {
  const { goal } = await getProfile();

  return (
    <div className="page relative">
      <Card>
        <CardHeader>
          <CardTitle className="title mb-2">New plan</CardTitle>
        </CardHeader>
        <CardContent>
          <NewPlanForm defaultFocus={goal ?? "general"} />
        </CardContent>
      </Card>
    </div>
  );
}
