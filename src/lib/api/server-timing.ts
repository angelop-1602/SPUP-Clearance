// Timings contain fixed metric names and durations only. Never include input,
// record IDs, signed URLs, credentials or other student/staff information.
export function serverTiming(authMs: number, dbMs: number, totalMs: number): string {
  const format = (ms: number) => (Number.isFinite(ms) ? Math.max(0, ms) : 0).toFixed(1);
  return `auth;dur=${format(authMs)}, db;dur=${format(dbMs)}, total;dur=${format(totalMs)}`;
}
