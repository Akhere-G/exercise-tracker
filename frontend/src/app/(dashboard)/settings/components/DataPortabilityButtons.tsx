"use client";
import { track } from "@/src/features/analytics/utils";
import { Download } from "lucide-react";
import { SettingsRow, SettingsSection } from "./SettingsSection";

const downloadClass =
  "flex min-h-10 items-center gap-2 rounded-lg bg-secondary px-3 text-sm font-medium text-foreground hover:bg-accent";

export default function DataPortabilityButtons() {
  return (
    <SettingsSection title="Your data">
      <SettingsRow label="Workout history" hint="Every set as a CSV file">
        <a
          href="/api/export/workouts"
          download
          className={downloadClass}
          onClick={() => track("click_export_data")}
        >
          <Download className="size-4" aria-hidden="true" />
          Export History (.csv)
        </a>
      </SettingsRow>
      <SettingsRow label="Body weight" hint="Every weigh-in as a CSV file">
        <a
          href="/api/export/body-weight"
          download
          className={downloadClass}
          onClick={() => track("click_export_data")}
        >
          <Download className="size-4" aria-hidden="true" />
          Export Body Weight (.csv)
        </a>
      </SettingsRow>
      <SettingsRow
        label="Routines"
        hint="Every exercise, set and target as a CSV file"
      >
        <a
          href="/api/export/routines"
          download
          className={downloadClass}
          onClick={() => track("click_export_data")}
        >
          <Download className="size-4" aria-hidden="true" />
          Export Routines (.csv)
        </a>
      </SettingsRow>
    </SettingsSection>
  );
}
