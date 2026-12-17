import { getPersonas } from "@/src/features/ai/queries";
import { Toaster } from "@/src/components/ui/sonner";
import OnboardingFlow from "@/src/features/onboarding/components/OnboardingFlow";

export default async function OnboardingPage() {
  const personas = await getPersonas();
  return (
    <>
      <OnboardingFlow personas={personas.success ? personas.data : []} />
      {/* The dashboard layout owns the other Toaster; this route is outside it. */}
      <Toaster position="top-center" theme="dark" richColors closeButton />
    </>
  );
}
