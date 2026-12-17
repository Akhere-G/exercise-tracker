"use client";

import Link from "next/link";
import { Button } from "@/src/components/ui/button";
import { openCookieSettings } from "../storage";

export function CookieSettingsCard() {
  return (
    <section className="flex flex-col">
      <h2 className="text-base">Privacy and cookies</h2>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-border py-3">
        <Button type="button" variant="outline" onClick={openCookieSettings}>
          Cookie settings
        </Button>
        <Link href="/privacy" className="text-sm">
          Privacy Policy
        </Link>
        <Link href="/terms" className="text-sm">
          Terms
        </Link>
      </div>
    </section>
  );
}
