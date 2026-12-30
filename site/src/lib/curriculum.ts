/**
 * The typed view over the generated curriculum index, plus the completion arithmetic.
 *
 * This module holds only the **index** — topic metadata and exercise names. The source
 * code for drills, solutions, and tests lives in `topics/<id>.json` and is fetched on
 * demand by `topicDetail.ts`, because it is ~340KB and only the page that actually runs
 * code needs any of it.
 *
 * Everything here is derived, never stored. The progress store records raw facts — "this
 * exercise passed", "this criterion is ticked" — and every percentage, status, and
 * "what next" answer is computed from those facts against the current curriculum. So when
 * a lesson is added or a drill renamed, the numbers move on their own rather than drifting
 * away from a stale cached total.
 */

import index from "../generated/curriculum.json" with { type: "json" };
import type { ProgressState } from "./progress.ts";

export interface ExerciseSummary {
  name: string;
  label: string;
  /** False for scaffolding given to the learner, e.g. topic 07's `Tokenizer` protocol. */
  todo: boolean;
  testCount: number;
}

export interface TopicSummary {
  number: string;
  id: string;
  title: string;
  lessonSlug: string;
  /** False for topic 11 (SQL), which needs a database and is self-assessed. */
  graded: boolean;
  exerciseCount: number;
  testCount: number;
  exercises: ExerciseSummary[];
}

export const topics: TopicSummary[] = (index as { topics: TopicSummary[] }).topics;

/** Phase 1 Part A is the only phase with lessons so far; the rest are roadmap-only. */
export const PHASE_WITH_LESSONS = "01-foundations";

/** Total pieces of work a learner can complete in Part A. */
export const TOTAL_EXERCISES = topics.reduce((sum, topic) => sum + topic.exerciseCount, 0);

export function topicByLessonSlug(slug: string): TopicSummary | undefined {
  return topics.find((topic) => topic.lessonSlug === slug);
}

export function topicById(id: string): TopicSummary | undefined {
  return topics.find((topic) => topic.id === id);
}

/** The exercises a learner actually has to write, excluding provided scaffolding. */
export function workableExercises<T extends { todo: boolean }>(topic: { exercises: T[] }): T[] {
  return topic.exercises.filter((exercise) => exercise.todo);
}

/**
 * The stable key an exercise's progress is filed under.
 *
 * Topic id plus definition name, so renaming a function retires its old record rather
 * than silently inheriting a pass it never earned.
 */
export function exerciseKey(topicId: string, exerciseName: string): string {
  return `${topicId}.${exerciseName}`;
}

export function criterionKey(phaseSlug: string, index_: number): string {
  return `${phaseSlug}.${index_}`;
}

export type Status = "complete" | "in-progress" | "upcoming";

/**
 * A rounded percentage that never claims 100% for unfinished work.
 *
 * Plain `Math.round` turns 199/200 into "100%", which reads as done when it is not. A bar
 * only reaches 100 when every item is.
 */
function percentOf(done: number, total: number): number {
  if (total === 0) return 0;
  if (done >= total) return 100;
  return Math.min(99, Math.round((done / total) * 100));
}

export interface TopicProgress {
  done: number;
  total: number;
  percent: number;
  status: Status;
  /** True when the learner marked the topic as already known instead of passing it. */
  testedOut: boolean;
}

/**
 * How far through a topic the learner is.
 *
 * A topic the learner has *tested out of* counts as complete — that is the point of the
 * option for someone who already knows the material — but the result says so, so the UI
 * can show "tested out" rather than "passed".
 *
 * @param topic - The topic to score.
 * @param state - The current progress snapshot.
 * @returns Counts, a rounded percentage, and a coarse status for styling.
 */
export function topicProgress(topic: TopicSummary, state: ProgressState): TopicProgress {
  const total = topic.exerciseCount;

  if (state.testedOut[topic.id]) {
    return { done: total, total, percent: percentOf(total, total), status: "complete", testedOut: true };
  }

  const done = topic.graded
    ? workableExercises(topic).filter(
        (exercise) => state.exercises[exerciseKey(topic.id, exercise.name)]?.passed,
      ).length
    : Object.keys(state.sqlDrills).filter((key) => key.startsWith(`${topic.id}.`)).length;

  // A lesson that has been opened counts as started even before any exercise passes,
  // otherwise reading a long lesson shows zero movement and feels like no progress.
  const started = done > 0 || Boolean(state.lessons[topic.lessonSlug]?.readAt);

  return {
    done,
    total,
    percent: percentOf(done, total),
    status: done === total && total > 0 ? "complete" : started ? "in-progress" : "upcoming",
    testedOut: false,
  };
}

/**
 * What a phase contains, as the pages know it at build time.
 *
 * `parts` is the list of part keys rather than a count, because a count cannot tell a
 * current part from a *retired* one: rewording a bullet changes its key (see `parts.ts`),
 * and an old tick still sitting in storage must not count toward the new total.
 */
export interface PhaseCounts {
  criteria: number;
  parts: readonly string[];
  /** The phase's name, for "Continue" and other places that only have the counts. */
  title?: string;
  /** The tracked sections, in document order. */
  sections?: readonly PhaseSection[];
}

/** One tracked section of a phase doc: a heading with checkboxes under it. */
export interface PhaseSection {
  /** The middle segment of its parts' keys, e.g. `core-skills.embeddings`. */
  id: string;
  title: string;
  /** The heading's id on the page, so links can land on it. */
  anchor: string;
}

export const NO_COUNTS: PhaseCounts = { criteria: 0, parts: [] };

export interface Tally {
  done: number;
  total: number;
}

export interface PhaseProgress {
  done: number;
  total: number;
  percent: number;
  status: Status;
  /** The pieces the headline number pools, for the label under each bar. */
  breakdown: { parts: Tally; criteria: Tally; drills?: Tally };
}

/**
 * How far through a phase the learner is.
 *
 * Every phase is scored on its **parts** (each skill bullet, project step, and resource)
 * plus its **exit criteria**. Phase 1 also counts its Part A **drills**, where a tested-out
 * topic counts as done. These are pooled into one number: they are not equal units of work
 * and the breakdown is shown alongside so the headline never has to pretend they are.
 */
export function phaseProgress(
  phaseSlug: string,
  counts: PhaseCounts,
  state: ProgressState,
): PhaseProgress {
  const parts: Tally = {
    done: counts.parts.filter((key) => state.parts[key]).length,
    total: counts.parts.length,
  };
  const criteria: Tally = {
    done: Array.from({ length: counts.criteria }).filter(
      (_, i) => state.criteria[criterionKey(phaseSlug, i)],
    ).length,
    total: counts.criteria,
  };
  const drills: Tally | undefined =
    phaseSlug === PHASE_WITH_LESSONS
      ? {
          done: topics.reduce((sum, topic) => sum + topicProgress(topic, state).done, 0),
          total: TOTAL_EXERCISES,
        }
      : undefined;

  const done = parts.done + criteria.done + (drills?.done ?? 0);
  const total = parts.total + criteria.total + (drills?.total ?? 0);

  return {
    done,
    total,
    percent: percentOf(done, total),
    status: total > 0 && done === total ? "complete" : done > 0 ? "in-progress" : "upcoming",
    breakdown: drills ? { parts, criteria, drills } : { parts, criteria },
  };
}

export interface SectionProgress extends PhaseSection, Tally {
  status: Status;
}

/**
 * How far through each section of a phase the learner is.
 *
 * Counted from the same part keys as `phaseProgress`, so the sections always add up to the
 * phase's parts figure.
 */
export function sectionProgress(counts: PhaseCounts, state: ProgressState): SectionProgress[] {
  return (counts.sections ?? []).map((section) => {
    const keys = counts.parts.filter((key) => key.split("/")[1] === section.id);
    const done = keys.filter((key) => state.parts[key]).length;
    const total = keys.length;
    return {
      ...section,
      done,
      total,
      status: done === total && total > 0 ? "complete" : done > 0 ? "in-progress" : "upcoming",
    };
  });
}

/** "12/71 parts · 2/5 criteria" — the label under a phase's bar. */
export function describeBreakdown(progress: PhaseProgress): string {
  const { parts, criteria, drills } = progress.breakdown;
  const pieces = [`${parts.done}/${parts.total} parts`, `${criteria.done}/${criteria.total} criteria`];
  if (drills) pieces.unshift(`${drills.done}/${drills.total} drills`);
  return pieces.join(" · ");
}

export interface NextUp {
  kind: "lesson" | "phase";
  href: string;
  label: string;
  detail: string;
}

/**
 * The phase the learner is in, or null when every phase is complete.
 *
 * Phases can be worked in any order, so this follows the last thing that was done rather
 * than the first gap in the list. Once that phase is complete it moves to the next
 * unfinished one after it, wrapping round to phases that were skipped. Someone who has done
 * nothing yet starts at the first phase.
 */
export function currentPhase(
  state: ProgressState,
  phaseSlugs: readonly string[],
  counts: Record<string, PhaseCounts>,
): string | null {
  const start = Math.max(0, phaseSlugs.indexOf(state.lastWorked?.phase ?? ""));
  const inOrder = [...phaseSlugs.slice(start), ...phaseSlugs.slice(0, start)];
  return (
    inOrder.find(
      (slug) => phaseProgress(slug, counts[slug] ?? NO_COUNTS, state).status !== "complete",
    ) ?? null
  );
}

/** The next Part A topic: the last one worked on, else the next unfinished one after it. */
function nextTopic(state: ProgressState): TopicSummary | undefined {
  const start = Math.max(
    0,
    topics.findIndex((topic) => topic.lessonSlug === state.lastWorked?.topic),
  );
  return [...topics.slice(start), ...topics.slice(0, start)].find(
    (topic) => topicProgress(topic, state).status !== "complete",
  );
}

/**
 * The single most useful thing to do next.
 *
 * Within the current phase (see `currentPhase`), in order:
 *
 *  1. In Phase 1, a Part A topic, unless the learner was last ticking the phase doc itself.
 *  2. The section last worked on, or the next unfinished one after it.
 *  3. The exit criteria, once every section is ticked.
 *
 * This is what makes the dashboard a guide rather than a menu: there is always exactly one
 * obvious next action, and it is where the learner left off.
 */
export function nextUp(
  state: ProgressState,
  phaseSlugs: readonly string[],
  counts: Record<string, PhaseCounts>,
): NextUp | null {
  const slug = currentPhase(state, phaseSlugs, counts);
  if (!slug) return null;

  const phaseCounts = counts[slug] ?? NO_COUNTS;
  const lastSection = state.lastWorked?.phase === slug ? state.lastWorked.section : undefined;
  const sections = sectionProgress(phaseCounts, state);
  const start = Math.max(
    0,
    sections.findIndex((section) => section.id === lastSection),
  );
  const section = [...sections.slice(start), ...sections.slice(0, start)].find(
    (candidate) => candidate.status !== "complete",
  );

  const topic = slug === PHASE_WITH_LESSONS ? nextTopic(state) : undefined;
  if (topic && !(lastSection && section)) {
    const progress = topicProgress(topic, state);
    return {
      kind: "lesson",
      href: `/learn/${topic.lessonSlug}`,
      label: `${topic.number}. ${topic.title}`,
      detail:
        progress.done === 0
          ? `${topic.exerciseCount} drills to go`
          : `${progress.done} of ${progress.total} drills done`,
    };
  }

  const progress = phaseProgress(slug, phaseCounts, state);
  const title = phaseCounts.title ?? slug.replace(/^\d{2}-/, "").replace(/-/g, " ");
  const { criteria } = progress.breakdown;
  return {
    kind: "phase",
    href: `/phases/${slug}${section ? `#${section.anchor}` : "#exit-criteria"}`,
    label: `Phase ${Number(slug.slice(0, 2))}: ${title}`,
    detail: section
      ? `${section.title}: ${section.done} of ${section.total} done`
      : `Exit criteria: ${criteria.done} of ${criteria.total} ticked`,
  };
}

/** A tick on something the current docs no longer contain. */
export interface RetiredTick {
  key: string;
  phase: string;
  /** What it said when it was ticked, if that was recorded. */
  text?: string;
}

/**
 * Ticks that no longer count, because the item was reworded or removed.
 *
 * They are left out of every total (a tick must not claim work on something that now says
 * something else), so they are listed instead of just disappearing.
 */
export function retiredTicks(
  state: ProgressState,
  counts: Record<string, PhaseCounts>,
): RetiredTick[] {
  const parts = new Set(Object.values(counts).flatMap((phase) => phase.parts));
  const criteria = new Set(
    Object.entries(counts).flatMap(([slug, phase]) =>
      Array.from({ length: phase.criteria }, (_, i) => criterionKey(slug, i)),
    ),
  );
  const ticked = (record: Record<string, boolean>, current: Set<string>): string[] =>
    Object.keys(record).filter((key) => record[key] && !current.has(key));

  return [...ticked(state.parts, parts), ...ticked(state.criteria, criteria)].map((key) => ({
    key,
    phase: key.split(/[/.]/)[0] ?? "",
    text: state.wording[key],
  }));
}

/**
 * Overall progress across the whole roadmap.
 *
 * Every phase's parts, criteria, and (for Phase 1) drills, pooled into one number. They are
 * not equivalent units of work and this does not pretend otherwise — it is a motivation
 * gauge, and the per-phase breakdowns carry the honest detail.
 */
export function overallProgress(
  state: ProgressState,
  counts: Record<string, PhaseCounts>,
): { done: number; total: number; percent: number } {
  let done = 0;
  let total = 0;

  for (const [slug, phaseCounts] of Object.entries(counts)) {
    const progress = phaseProgress(slug, phaseCounts, state);
    done += progress.done;
    total += progress.total;
  }

  return { done, total, percent: percentOf(done, total) };
}
