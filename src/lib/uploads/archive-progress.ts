// Report at most 21 progress values to avoid flooding React or the worker channel.
export function compressionProgress(percent: number, previous: number): number | null {
  if (!Number.isFinite(percent)) return null;
  const rounded = Math.floor(Math.min(100, Math.max(0, percent)) / 5) * 5;
  return rounded > previous ? rounded : null;
}
