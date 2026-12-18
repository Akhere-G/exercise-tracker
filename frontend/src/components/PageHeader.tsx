import type { ReactNode } from "react";

export default function PageHeader({
  actions,
  title,
}: {
  actions?: ReactNode;
  title: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl gap-2 w-full">{title}</h1>
      {actions}
    </div>
  );
}
