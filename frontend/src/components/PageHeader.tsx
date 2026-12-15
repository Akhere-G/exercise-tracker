import type { ReactNode } from "react";

/** The one page title on every screen: an h1 with optional actions on the right. */
export default function PageHeader({
  title,
  actions,
}: {
  title: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl">{title}</h1>
      {actions}
    </div>
  );
}
