import type { ReactNode } from "react";

export interface StatItem {
  label: string;
  value: ReactNode;
}

/** Numbers first: a flat grid of large tabular values with small labels. */
export default function StatGrid({ items }: { items: StatItem[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 md:grid-cols-3">
      {items.map(({ label, value }) => (
        <div key={label} className="border-t border-border py-3">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
