"use client";

import ErrorState from "@/src/components/ErrorState";

/** Catches a failed render on screens outside the signed-in app (login, onboarding). */
export default function RootError({ reset }: { reset: () => void }) {
  return (
    <div className="page">
      <ErrorState onRetry={reset} />
    </div>
  );
}
