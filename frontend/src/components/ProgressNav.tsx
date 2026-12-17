"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/src/lib/componentUtils";

const SECTIONS = [
  { href: "/stats", label: "Stats" },
  { href: "/achievements", label: "Achievements" },
  { href: "/body", label: "Body weight" },
];

/** Section links shared by the three Progress screens. */
export default function ProgressNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Progress sections"
      className="no-scrollbar mt-4 flex gap-6 overflow-x-auto border-b border-border"
    >
      {SECTIONS.map(({ href, label }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px flex min-h-11 items-center whitespace-nowrap border-b-2 text-sm",
              active
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
