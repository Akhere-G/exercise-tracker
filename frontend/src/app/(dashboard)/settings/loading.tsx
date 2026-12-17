import PageHeader from "@/src/components/PageHeader";
import { LoadingRegion, Skeleton } from "@/src/components/ui/skeleton";

/** Rows per section, matching the Training, Goals, Your data and Account groups. */
const SECTION_ROWS = [3, 2, 2, 1];

export default function Loading() {
  return (
    <div className="page flex flex-col gap-8">
      <PageHeader title="Settings" />
      <LoadingRegion label="Loading settings" className="flex flex-col gap-8">
        {SECTION_ROWS.map((rows, section) => (
          <div key={section} className="flex flex-col">
            <Skeleton className="h-5 w-28" />
            <div className="mt-2 divide-y divide-border border-y border-border">
              {Array.from({ length: rows }, (_, row) => (
                <div
                  key={row}
                  className="flex min-h-14 items-center justify-between gap-4 py-2"
                >
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-9 w-44 rounded-lg" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </LoadingRegion>
    </div>
  );
}
