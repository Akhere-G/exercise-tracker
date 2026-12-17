import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AppNav from "./AppNav";
import { usePathname } from "@/tests/navigation";

vi.mock("next/navigation", () => import("@/tests/navigation"));

function currentTab(pathname: string) {
  vi.mocked(usePathname).mockReturnValue(pathname);
  render(<AppNav />);
  return screen
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page")
    .map((link) => link.textContent);
}

describe("AppNav", () => {
  it("labels the four destinations", () => {
    currentTab("/routines");
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual([
      "Routines",
      "History",
      "Progress",
      "Settings",
    ]);
  });

  it.each([
    ["/routines", "Routines"],
    ["/routines/12", "Routines"],
    ["/programs", "Routines"],
    ["/workouts/active", "Routines"],
    ["/workouts", "History"],
    ["/workouts/summary/3", "History"],
    ["/stats", "Progress"],
    ["/achievements", "Progress"],
    ["/body", "Progress"],
    ["/settings", "Settings"],
  ])("marks %s as the %s tab", (pathname, label) => {
    expect(currentTab(pathname)).toEqual([label]);
  });
});
