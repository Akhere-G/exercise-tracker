"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/src/components/ui/button";

/**
 * A load failure that is not mistaken for "no data". Without onRetry it
 * refetches the current route.
 */
export default function ErrorState({
  title = "Something went wrong",
  description = "Your data is safe. Try again in a moment.",
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  const router = useRouter();

  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-2 py-10 text-center"
    >
      <p className="font-medium">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{description}</p>
      <Button
        type="button"
        variant="outline"
        className="mt-2"
        onClick={onRetry ?? (() => router.refresh())}
      >
        Try again
      </Button>
    </div>
  );
}
