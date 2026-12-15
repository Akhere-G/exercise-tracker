import Link from "next/link";
import { cn } from "@/src/lib/componentUtils";

export interface SegmentedNavItem {
  href: string;
  label: string;
  active: boolean;
}

/** A row of linked options where exactly one is current (tabs, ranges). */
export default function SegmentedNav({
  items,
  label,
  className,
}: {
  items: SegmentedNavItem[];
  label: string;
  className?: string;
}) {
  return (
    <nav
      aria-label={label}
      className={cn(
        "no-scrollbar flex gap-1 overflow-x-auto rounded-lg bg-card p-1",
        className,
      )}
    >
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.active ? "page" : undefined}
          className={cn(
            "flex min-h-9 flex-1 items-center justify-center whitespace-nowrap rounded-md px-3 text-sm",
            item.active
              ? "bg-secondary font-medium text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
