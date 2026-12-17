"use client";

import ErrorState from "@/src/components/ErrorState";

export default function DashboardError({ reset }: { reset: () => void }) {
  return (
    <div className="page">
      <ErrorState onRetry={reset} />
    </div>
  );
}
