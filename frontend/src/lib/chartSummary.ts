/** A chart in words, for people who cannot see it: the span and the latest value. */
export function summariseSeries(
  name: string,
  points: { x: number | string; y: number | string }[],
  unit = "",
): string {
  const first = points.at(0);
  const latest = points.at(-1);
  if (!first || !latest) return `${name}: no data`;

  const withUnit = (value: number | string) =>
    unit ? `${value} ${unit}` : `${value}`;

  return `${name}, ${first.x} to ${latest.x}. Started at ${withUnit(first.y)}, latest ${withUnit(latest.y)}.`;
}
