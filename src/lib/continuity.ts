import { daysBetween, windowLastDay } from "./dates";
import type { Session } from "./types";

/** Events spread over more than this many days are candidates for being continuous. */
export const LONG_RUNNING_DAYS = 7;
/** A spread-out event with this many session days in the window is continuous (an exhibition with opening hours). */
export const CONTINUOUS_MIN_DAYS = 8;
/** ...or when its session days cover this share of its days inside the window (exhibitions in their last days). */
export const CONTINUOUS_MIN_COVERAGE = 0.6;

export const isSpreadOut = (start: string, end: string) => daysBetween(start, end) > LONG_RUNNING_DAYS;

/** Continuity of an event that lists several sessions; `sessions` are those inside the window. */
export function isContinuousBySessions(
  span: { start: string; end: string },
  sessions: Session[],
  window: { today: string; days: number },
): boolean {
  if (!isSpreadOut(span.start, span.end)) return false;
  const sessionDays = new Set(sessions.map((s) => s.date)).size;
  if (sessionDays >= CONTINUOUS_MIN_DAYS) return true;
  const lastDay = windowLastDay(window);
  const from = span.start > window.today ? span.start : window.today;
  const to = span.end < lastDay ? span.end : lastDay;
  const eventDaysInWindow = daysBetween(from, to) + 1;
  return eventDaysInWindow > 0 && sessionDays / eventDaysInWindow >= CONTINUOUS_MIN_COVERAGE;
}
