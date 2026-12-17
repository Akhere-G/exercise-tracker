"use client";
import { useState } from "react";
import { toast } from "sonner";
import { updateProfile } from "@/src/features/profile/actions";
import { useProfile } from "@/src/features/profile/components/ProfileProvider";
import { Persona } from "@/src/features/ai/types";
import {
  CoachPersona,
  EffortMetric,
  ProfileUpdate,
} from "@/src/features/profile/types";
import { WeightUnit } from "@/src/lib/units";
import { SavedNotice, SettingsRow, SettingsSection } from "./SettingsSection";
import { useSavedNotice } from "./useSavedNotice";

const UNITS: { value: WeightUnit; label: string }[] = [
  { value: "kg", label: "Kilograms (kg)" },
  { value: "lb", label: "Pounds (lb)" },
];

const EFFORT_METRICS: { value: EffortMetric; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "rpe", label: "RPE (rate of perceived exertion)" },
  { value: "rir", label: "RIR (reps in reserve)" },
];

export default function PreferencesCard({
  personas = [],
}: {
  personas?: Persona[];
}) {
  const profile = useProfile();
  const [isSaving, setIsSaving] = useState(false);
  const [saved, flashSaved] = useSavedNotice();

  async function save(update: ProfileUpdate) {
    setIsSaving(true);
    const response = await updateProfile(update);
    setIsSaving(false);

    if (response.success) {
      flashSaved();
    } else {
      toast.error(response.error ?? "Could not save your preferences.");
    }
  }

  return (
    <SettingsSection title="Training">
      <SettingsRow label="Weight unit" htmlFor="weight-unit">
        <select
          id="weight-unit"
          value={profile.weightUnit}
          disabled={isSaving}
          onChange={(e) => save({ weightUnit: e.target.value as WeightUnit })}
        >
          {UNITS.map((u) => (
            <option key={u.value} value={u.value}>
              {u.label}
            </option>
          ))}
        </select>
      </SettingsRow>

      <SettingsRow label="Track effort per set" htmlFor="effort-metric">
        <select
          id="effort-metric"
          value={profile.effortMetric}
          disabled={isSaving}
          onChange={(e) =>
            save({ effortMetric: e.target.value as EffortMetric })
          }
        >
          {EFFORT_METRICS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </SettingsRow>

      {personas.length > 0 && (
        <SettingsRow label="Coach" htmlFor="coach-persona">
          <select
            id="coach-persona"
            value={profile.coachPersona}
            disabled={isSaving}
            onChange={(e) =>
              save({ coachPersona: e.target.value as CoachPersona })
            }
          >
            {personas.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.name} – {p.tagline}
              </option>
            ))}
          </select>
        </SettingsRow>
      )}
      <SavedNotice visible={saved} />
    </SettingsSection>
  );
}
