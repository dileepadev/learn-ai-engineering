import { useEffect, useState } from "react";
import { href } from "../lib/href.ts";
import { currentPhase, phaseProgress, type PhaseCounts } from "../lib/curriculum.ts";
import { EDITION, EDITION_DEADLINE, NEXT_EDITION } from "../lib/edition.ts";
import { MAX_HOURS_PER_WEEK, setFinishBy, setHoursPerWeek } from "../lib/progress.ts";
import {
  effortHours,
  hoursRemaining,
  planDeadline,
  planSprint,
  toLocalDate,
  type Pace,
} from "../lib/sprint.ts";
import { useHydrated, useProgress } from "../lib/useProgress.ts";

export interface SprintPhase {
  slug: string;
  number: string;
  title: string;
  effort?: string;
  counts: PhaseCounts;
}

/** "Nov 13", or "Jan 12, 2027" when the date is not in the current year. */
function formatDate(localDate: string, today: string): string {
  const [year, month, day] = localDate.split("-").map(Number);
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: localDate.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year!, month! - 1, day!)));
}

function hours(value: number): string {
  return value >= 10 ? `${Math.round(value)}` : value.toFixed(1).replace(/\.0$/, "");
}

const days = (count: number): string => `${count} ${count === 1 ? "day" : "days"}`;

/**
 * The status colours are bright fills, too light to pass contrast as text on the light
 * theme, so the colour goes on a dot and the words stay in body ink.
 */
const PACE_COPY: Record<Pace, { dot: string; label: string }> = {
  done: { dot: "bg-done", label: "Every phase is complete" },
  "on-track": { dot: "bg-done", label: "On track at your hours" },
  behind: { dot: "bg-doing", label: "Behind at your hours. Add time, move the date, or test out what you know." },
  unknown: { dot: "bg-line-strong", label: "Set your hours a week to check your pace" },
  over: { dot: "bg-doing", label: "Your finish date has passed. Pick a new one to keep planning." },
  "no-date": { dot: "bg-line-strong", label: "Pick a finish date to get a date for every phase" },
};

/**
 * The plan: a finish date, the pace it takes to make it, and a finish-by date for each phase.
 *
 * `today` is read only after mount. The server has no idea what day it is for the viewer,
 * and rendering a date there would hydrate as a mismatch the moment the viewer's clock
 * disagrees.
 */
export function SprintPanel({ phases }: { phases: SprintPhase[] }) {
  const state = useProgress();
  const hydrated = useHydrated();
  const [today, setToday] = useState<string | null>(null);

  useEffect(() => {
    setToday(toLocalDate(new Date()));
  }, []);

  if (!hydrated || !today) {
    return <div className="mt-10 h-64 animate-pulse rounded-xl border border-line bg-sunken" />;
  }

  const loads = phases.map((phase) => {
    const progress = phaseProgress(phase.slug, phase.counts, state);
    return {
      slug: phase.slug,
      title: phase.title,
      effortHours: effortHours(phase.effort),
      doneFraction: progress.total === 0 ? 0 : progress.done / progress.total,
    };
  });
  const deadline = planDeadline({
    finishBy: state.plan.finishBy,
    editionDeadline: EDITION_DEADLINE,
    today,
    hoursLeft: hoursRemaining(loads),
    maxHoursPerWeek: MAX_HOURS_PER_WEEK,
  });
  const counts = Object.fromEntries(phases.map((phase) => [phase.slug, phase.counts]));
  const plan = planSprint({
    today,
    deadline,
    current: currentPhase(
      state,
      phases.map((phase) => phase.slug),
      counts,
    ),
    hoursPerWeek: state.plan.hoursPerWeek,
    phases: loads,
  });

  const pace = PACE_COPY[plan.pace];
  const numberBySlug = Object.fromEntries(phases.map((phase) => [phase.slug, phase.number]));
  const date = (value: string): string => formatDate(value, today);

  return (
    <section
      className="mt-10 rounded-xl border border-line bg-raised p-5 sm:p-6"
      aria-labelledby="sprint-heading"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-accent">Your plan</p>
          <h2 id="sprint-heading" className="mt-1 text-xl font-semibold tracking-tight">
            {deadline ? `Finish the ${EDITION} edition by ${date(deadline)}` : `Finish the ${EDITION} edition on your own schedule`}
          </h2>
          <p className="mt-1.5 flex items-baseline gap-2 text-sm font-medium">
            <span className={`size-2 shrink-0 rounded-full ${pace.dot}`} aria-hidden="true" />
            {pace.label}
          </p>
        </div>
        {plan.daysLeft > 0 ? (
          <div className="shrink-0 sm:text-right">
            <div className="text-4xl font-bold tabular-nums tracking-tight">{plan.daysLeft}</div>
            <div className="text-sm text-muted">{plan.daysLeft === 1 ? "day left" : "days left"}</div>
          </div>
        ) : null}
      </div>

      <dl className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-line bg-surface p-4">
          <dt className="text-xs text-muted">
            <label htmlFor="sprint-date">Finish by</label>
          </dt>
          <dd className="mt-1">
            <input
              id="sprint-date"
              type="date"
              min={today}
              value={deadline ?? ""}
              onChange={(event) => setFinishBy(event.target.value || null)}
              className="w-full rounded-md border border-line bg-raised px-2 py-1 font-semibold tabular-nums"
            />
          </dd>
        </div>
        <div className="rounded-lg border border-line bg-surface p-4">
          <dt className="text-xs text-muted">
            <label htmlFor="sprint-hours">Your hours a week</label>
          </dt>
          <dd className="mt-1">
            <input
              id="sprint-hours"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_HOURS_PER_WEEK}
              placeholder="e.g. 10"
              value={state.plan.hoursPerWeek ?? ""}
              onChange={(event) => {
                const value = Number.parseInt(event.target.value, 10);
                setHoursPerWeek(Number.isNaN(value) ? null : value);
              }}
              className="w-full rounded-md border border-line bg-raised px-2 py-1 font-semibold tabular-nums"
            />
          </dd>
        </div>
        <div className="rounded-lg border border-line bg-surface p-4">
          <dt className="text-xs text-muted">Work left</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">≈ {hours(plan.hoursLeft)} h</dd>
        </div>
        <div className="rounded-lg border border-line bg-surface p-4">
          <dt className="text-xs text-muted">Pace needed</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">
            {plan.hoursPerWeekNeeded === null ? (
              <span className="text-base font-medium text-muted">Needs a finish date</span>
            ) : plan.hoursPerWeekNeeded > MAX_HOURS_PER_WEEK ? (
              <span className="text-base font-medium text-muted">More than a week holds</span>
            ) : (
              `≈ ${hours(plan.hoursPerWeekNeeded)} h/week`
            )}
          </dd>
        </div>
      </dl>

      {plan.projectedFinish ? (
        <p className="mt-3 text-sm text-muted">
          At {state.plan.hoursPerWeek} hours a week you finish around{" "}
          <strong className="font-semibold text-ink">{date(plan.projectedFinish)}</strong>
          {plan.daysToSpare === null || plan.daysLeft === 0
            ? "."
            : plan.daysToSpare >= 0
              ? `, with ${days(plan.daysToSpare)} to spare.`
              : `, ${days(-plan.daysToSpare)} late.`}
        </p>
      ) : null}

      {/* grid-cols-1, not the implicit track: an implicit `auto` column grows to the
          widest title's min-content, and `truncate` never gets a chance to clip it. */}
      <ol className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {plan.phases.map((phase) => (
          <li
            key={phase.slug}
            className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm ${
              phase.state === "current" ? "border-accent/40 bg-accent-soft" : "border-line"
            }`}
          >
            <span className="font-mono text-xs text-muted">{numberBySlug[phase.slug]}</span>
            <a
              href={href(`/phases/${phase.slug}`)}
              className={`min-w-0 flex-1 truncate hover:underline ${
                phase.state === "done" ? "text-muted line-through decoration-faint" : "font-medium"
              }`}
            >
              {phase.title}
            </a>
            <span className="shrink-0 text-xs tabular-nums text-muted">
              {phase.state === "done"
                ? "Done"
                : [
                    phase.state === "current" ? "Now" : "",
                    phase.finishBy ? `by ${date(phase.finishBy)}` : `≈ ${hours(phase.hoursLeft)} h`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
            </span>
          </li>
        ))}
      </ol>

      <p className="mt-4 text-xs leading-relaxed text-muted">
        Hours come from each phase’s effort budget, scaled by what you have ticked, so testing
        out of what you already know moves every date. Your date and hours are saved in this
        browser. The {NEXT_EDITION} edition will be a new release with a refreshed curriculum;
        this one stays usable until then.
      </p>
    </section>
  );
}
