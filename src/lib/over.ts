/** Minutes after its start that a session or event of unknown end counts as over (page and calendar export). */
export const OVER_AFTER_MINUTES = 60;

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Over at `time` (Paris) on the day it starts. Untimed never is; one ending after midnight not before that day ends. */
export function isOverAt(session: { start: string; end: string; end_date?: string }, time: string): boolean {
  if (!session.start) return false;
  const { start, end } = session;
  if (session.end_date || (end && end < start)) return false;
  if (end && end > start) return time >= end;
  return minutesOf(time) > minutesOf(start) + OVER_AFTER_MINUTES;
}
