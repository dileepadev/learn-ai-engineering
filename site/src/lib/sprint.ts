/**
 * The planner: what is left, when each phase has to be finished to make the finish date, and
 * whether the learner's weekly hours get them there.
 *
 * The finish date is the learner's own if they set one, otherwise the edition's deadline.
 * Once nobody could meet the edition's deadline any more there is no sensible default, so the
 * planner asks for a date instead of telling everyone who arrives later that they missed it.
 *
 * Everything here is a pure function of today's date, the deadline, and progress, so the
 * plan is recomputed on every view and never goes stale. Two simplifications, stated
 * plainly because they shape every number on the panel:
 *
 *  - **Effort comes from the docs.** Each phase's `**Effort:**` line ("~25–40 hours") is the
 *    budget; the hours left in a phase are that budget times the share of its items not yet
 *    ticked. Testing out of what you know therefore shrinks the plan honestly.
 *  - **Dates are calendar dates, not instants.** Everything is a `YYYY-MM-DD` string and
 *    arithmetic happens on whole days, so a time zone or daylight-saving change can never
 *    move a deadline by a day.
 */

export interface PhaseLoad {
  slug: string;
  title: string;
  /** The phase's whole budget, in hours (see `effortHours`). */
  effortHours: number;
  /** How much of the phase is ticked, 0–1. */
  doneFraction: number;
}

export interface PhaseTarget {
  slug: string;
  title: string;
  hoursLeft: number;
  /** Finish by this local date to stay on schedule; null once done or past the deadline. */
  finishBy: string | null;
  /** `current` is the phase the learner is working on now (see `currentPhase`). */
  state: "done" | "current" | "upcoming";
}

export type Pace = "done" | "on-track" | "behind" | "unknown" | "over" | "no-date";

export interface SprintPlan {
  /** Days from today to the deadline, both included; 0 once it has passed or if there is none. */
  daysLeft: number;
  hoursLeft: number;
  /** Hours a week needed to finish on time; null when no days are left. */
  hoursPerWeekNeeded: number | null;
  /** The finish date at the learner's stated hours, or null if they have not set any. */
  projectedFinish: string | null;
  /** Days between the projected finish and the deadline; negative means late. */
  daysToSpare: number | null;
  pace: Pace;
  phases: PhaseTarget[];
}

const DAY_MS = 86_400_000;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** Today (or any instant) as the viewer's own local calendar date. */
export function toLocalDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** A `YYYY-MM-DD` date as a whole-day number, in UTC so no offset can shift it. */
function dayNumber(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  return Date.UTC(year!, month! - 1, day!) / DAY_MS;
}

function fromDayNumber(day: number): string {
  const date = new Date(day * DAY_MS);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from);
}

export function addDays(date: string, days: number): string {
  return fromDayNumber(dayNumber(date) + days);
}

/**
 * Read a phase doc's `**Effort:**` line as a number of hours.
 *
 * "~25–40 hours" → 32.5 (the midpoint); "40+ hours" → 40 (the floor). Anything else falls
 * back, so a reworded effort line degrades the estimate instead of breaking the planner.
 */
export function effortHours(effort: string | undefined, fallback = 30): number {
  if (!effort) return fallback;
  const range = /(\d+)\s*[–—-]\s*(\d+)\s*hours?/i.exec(effort);
  if (range) return (Number(range[1]) + Number(range[2])) / 2;
  const single = /(\d+)\s*\+?\s*hours?/i.exec(effort);
  if (single) return Number(single[1]);
  return fallback;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

/** Hours left across every phase, after what is already ticked. */
export function hoursRemaining(phases: readonly PhaseLoad[]): number {
  return phases.reduce(
    (sum, phase) => sum + phase.effortHours * (1 - clamp01(phase.doneFraction)),
    0,
  );
}

/**
 * The date to plan towards, or null when the learner has to pick one.
 *
 * The learner's own date always wins, even after it has passed, so the panel can say so
 * rather than quietly switching to another date. The edition's date is only a default, and
 * it stops being offered once it is out of reach: a newcomer on its last day should be asked
 * when they want to finish, not told to work 1,700 hours a week.
 */
export function planDeadline(input: {
  finishBy: string | null;
  editionDeadline: string;
  today: string;
  hoursLeft: number;
  maxHoursPerWeek: number;
}): string | null {
  const { finishBy, editionDeadline, today, hoursLeft, maxHoursPerWeek } = input;
  if (finishBy) return finishBy;
  const daysLeft = daysBetween(today, editionDeadline) + 1;
  if (daysLeft <= 0) return null;
  return (hoursLeft * 7) / daysLeft <= maxHoursPerWeek ? editionDeadline : null;
}

/**
 * Plan the rest of the edition from today.
 *
 * Remaining days are shared out across unfinished phases, in proportion to the hours each
 * has left, so every phase gets a "finish by" date and the last one lands on the deadline.
 * The phase being worked on comes first, then the others in roadmap order: phases can be
 * done in any order, and the plan has to follow the learner rather than the other way round.
 *
 * Whether that is achievable is a separate question, answered by comparing the hours a week
 * it needs with the hours a week the learner says they have.
 */
export function planSprint(input: {
  today: string;
  deadline: string | null;
  phases: PhaseLoad[];
  hoursPerWeek: number | null;
  /** Slug of the phase being worked on; defaults to the first unfinished one. */
  current?: string | null;
}): SprintPlan {
  const { today, deadline, phases, hoursPerWeek } = input;
  const isDone = (phase: PhaseLoad): boolean => clamp01(phase.doneFraction) >= 1;

  const hoursLeftByPhase = phases.map((phase) => phase.effortHours * (1 - clamp01(phase.doneFraction)));
  const hoursLeft = hoursRemaining(phases);
  const daysLeft = deadline === null ? 0 : Math.max(0, daysBetween(today, deadline) + 1);
  const allDone = phases.every(isDone);

  const unfinished = phases.map((_, index) => index).filter((index) => !isDone(phases[index]!));
  const current =
    unfinished.find((index) => phases[index]!.slug === input.current) ?? unfinished[0];
  const schedule = [
    ...unfinished.filter((index) => index === current),
    ...unfinished.filter((index) => index !== current),
  ];

  const finishByIndex = new Map<number, string>();
  let cumulative = 0;
  for (const index of schedule) {
    cumulative += hoursLeftByPhase[index]!;
    if (daysLeft > 0 && hoursLeft > 0) {
      const day = Math.max(1, Math.ceil((daysLeft * cumulative) / hoursLeft));
      finishByIndex.set(index, addDays(today, day - 1));
    }
  }

  const targets: PhaseTarget[] = phases.map((phase, index) => ({
    slug: phase.slug,
    title: phase.title,
    hoursLeft: isDone(phase) ? 0 : hoursLeftByPhase[index]!,
    finishBy: finishByIndex.get(index) ?? null,
    state: isDone(phase) ? "done" : index === current ? "current" : "upcoming",
  }));

  const hoursPerWeekNeeded = daysLeft > 0 ? (hoursLeft * 7) / daysLeft : null;

  let projectedFinish: string | null = null;
  let daysToSpare: number | null = null;
  if (hoursPerWeek && hoursPerWeek > 0 && hoursLeft > 0) {
    // `(h * 7) / perWeek`, not `h / (perWeek / 7)`: 4/7 is not exact in floating point, and
    // `ceil` would turn 70.00000000000001 into a phantom 71st day.
    const daysNeeded = Math.ceil((hoursLeft * 7) / hoursPerWeek - 1e-9);
    projectedFinish = addDays(today, daysNeeded - 1);
    daysToSpare = deadline === null ? null : daysBetween(projectedFinish, deadline);
  }

  let pace: Pace;
  if (allDone) pace = "done";
  else if (deadline === null) pace = "no-date";
  else if (daysLeft === 0) pace = "over";
  else if (daysToSpare === null) pace = "unknown";
  else pace = daysToSpare >= 0 ? "on-track" : "behind";

  return { daysLeft, hoursLeft, hoursPerWeekNeeded, projectedFinish, daysToSpare, pace, phases: targets };
}

/**
 * Condense a phase's effort line to the hours it names.
 *
 * The docs write these as full sentences, which is right for a phase page and far too long
 * for a card. The full text is still shown in the phase header.
 */
export function shortEffort(effort: string | undefined): string | undefined {
  const hours = /\d+(?:\s*[–-]\s*\d+)?\+?\s*hours?/i.exec(effort ?? "");
  return hours?.[0].replace(/\s+/g, " ");
}
