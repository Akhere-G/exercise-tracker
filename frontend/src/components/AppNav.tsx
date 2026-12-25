"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Calendar,
  ChartColumn,
  Dumbbell,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/src/lib/componentUtils";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Path prefixes that keep this tab highlighted (the tab's own href is always included). */
  also?: string[];
}

export const NAV_ITEMS: NavItem[] = [
  {
    href: "/routines",
    label: "Routines",
    icon: Dumbbell,
    also: ["/programs", "/plans", "/workouts/active"],
  },
  { href: "/workouts", label: "History", icon: Calendar },
  {
    href: "/stats",
    label: "Progress",
    icon: ChartColumn,
    also: ["/achievements", "/body"],
  },
  { href: "/settings", label: "Settings", icon: Settings },
];

function startsWithPath(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isNavItemActive(pathname: string, item: NavItem) {
  const paths = [item.href, ...(item.also ?? [])];
  if (
    item.href === "/workouts" &&
    startsWithPath(pathname, "/workouts/active")
  ) {
    return false;
  }
  return paths.some((path) => startsWithPath(pathname, path));
}

export default function AppNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Main"
      className="shrink-0 border-t border-border bg-card lg:order-first lg:w-56 lg:border-t-0 lg:border-r"
    >
      <ul className="grid grid-cols-4 lg:flex lg:flex-col lg:gap-1 lg:p-3">
        {NAV_ITEMS.map((item) => {
          const active = isNavItemActive(pathname, item);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-1 px-2 py-2 text-xs font-medium transition-colors",
                  "lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-lg lg:px-3 lg:text-sm",
                  active
                    ? "text-primary lg:bg-secondary"
                    : "text-muted-foreground hover:text-foreground hover:opacity-100",
                )}
              >
                <Icon className="size-5" aria-hidden="true" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
