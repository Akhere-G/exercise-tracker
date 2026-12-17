import type { ReactNode } from "react";

/** A titled group of settings: a heading, then rows separated by dividers. */
export function SettingsSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col">
      <h2 className="text-base">{title}</h2>
      {description && (
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      )}
      <div className="mt-2 divide-y divide-border border-y border-border">
        {children}
      </div>
    </section>
  );
}

/** One setting: label (and optional hint) on the left, control on the right. */
export function SettingsRow({
  label,
  htmlFor,
  hintId,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  hintId?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-4 py-2">
      <div className="min-w-0 flex-1">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-sm font-medium">
            {label}
          </label>
        ) : (
          <p className="text-sm font-medium">{label}</p>
        )}
        {hint && (
          <p id={hintId} className="text-xs text-muted-foreground">
            {hint}
          </p>
        )}
      </div>
      <div className="flex w-44 shrink-0 justify-end [&_select]:text-ellipsis [&_select]:py-2 [&_select]:text-sm">
        {children}
      </div>
    </div>
  );
}

/** Announces "Saved" politely after a setting is stored. */
export function SavedNotice({ visible }: { visible: boolean }) {
  return (
    <p role="status" className="h-5 text-right text-xs text-primary">
      {visible ? "Saved" : ""}
    </p>
  );
}
