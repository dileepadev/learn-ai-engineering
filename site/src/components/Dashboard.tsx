import { href } from "../lib/href.ts";
import { useProgress, useHydrated } from "../lib/useProgress.ts";
import { ProgressRing, ProgressBar } from "./ProgressRing.tsx";
import { SprintPanel } from "./SprintPanel.tsx";
import { EDITION } from "../lib/edition.ts";
import { emit, OPEN_SEARCH } from "../lib/events.ts";
import { pathNames, resolvePath } from "../lib/choices.ts";
import type { Choices } from "../lib/choicesSchema.ts";
import {
  currentPhase,
  describeBreakdown,
  nextUp,
  overallProgress,
  phaseProgress,
  topicProgress,
  topics,
  type PhaseCounts,
  type Status,
} from "../lib/curriculum.ts";

export interface PhaseMeta {
  slug: string;
  number: string;
  title: string;
  goal?: string;
  youBuild?: string;
  effort?: string;
  counts: PhaseCounts;
}

interface DashboardProps {
  phases: PhaseMeta[];
  choices: Choices;
}

const STATUS_LABEL: Record<Status, string> = {
  complete: "Complete",
  "in-progress": "In progress",
  upcoming: "Not started",
};

const STATUS_DOT: Record<Status, string> = {
  complete: "bg-done",
  "in-progress": "bg-doing",
  upcoming: "bg-line-strong",
};

/**
 * Condense a phase's effort line to the hours it names.
 *
 * The docs write these as full sentences — Phase 1's is "~30–50 hours if Python is new
 * territory; a fraction of that as a refresher. Either way, don't skip the projects." —
 * which is right for a phase page and far too long for a card footer. The full text is
 * still shown in the phase header.
 */
function shortEffort(effort: string | undefined): string | undefined {
  if (!effort) return undefined;
  const hours = /~?\s*\d+\s*[–—-]?\s*\d*\s*hours?/i.exec(effort);
  return hours ? hours[0].replace(/\s+/g, " ").trim() : undefined;
}

function StatusPill({ status }: { status: Status }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
      <span className={`size-1.5 rounded-full ${STATUS_DOT[status]}`} aria-hidden="true" />
      {STATUS_LABEL[status]}
    </span>
  );
}

/**
 * The landing view.
 *
 * Ordered to answer the five questions a learner arrives with, top to bottom: what am I
 * learning, where am I, what next, what have I done, how far along am I overall. The
 * "Continue" card is the single loudest element on the page — the site should tell you
 * what to do, not present a menu and leave you to choose.
 */
export function Dashboard({ phases, choices }: DashboardProps) {
  const state = useProgress();
  const hydrated = useHydrated();

  const counts = Object.fromEntries(phases.map((phase) => [phase.slug, phase.counts]));
  const overall = overallProgress(state, counts);
  const slugs = phases.map((phase) => phase.slug);
  const next = nextUp(state, slugs, counts);

  const started = overall.done > 0;
  // Where the learner last worked, not the first gap: phases can be done in any order.
  const current = currentPhase(state, slugs, counts);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      {/* ---- Hero: what am I learning, and how far along am I ---- */}
      <section className="flex flex-col-reverse items-start gap-8 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-accent">
            {EDITION} edition · work in any order, at your own pace
          </p>
          <h1 className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">
            Learn AI engineering by building
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-muted">
            Eight phases, from Python fundamentals to a deployed capstone. Every skill,
            project step, and resource is a part you can tick, and Phase 1’s drills run in
            your browser against the real pytest suite. Already know something? Tick it or
            test out, and the plan below moves.
          </p>
        </div>

        {/* The ring is the first place anyone looks for their progress, so it is the link to
            the full breakdown, and says so in words rather than hoping people try clicking it. */}
        <a
          href={href("/progress")}
          className="group flex shrink-0 flex-col items-center gap-2 rounded-xl p-2 transition-colors hover:bg-sunken"
        >
          {hydrated ? (
            <ProgressRing
              percent={overall.percent}
              label={`${overall.percent}%`}
              sublabel={`${overall.done} / ${overall.total}`}
            />
          ) : (
            <div className="size-33 shrink-0 animate-pulse rounded-full bg-sunken" />
          )}
          <span className="text-sm font-medium text-accent group-hover:underline">
            See your progress →
          </span>
        </a>
      </section>

      {/* ---- The single next action ---- */}
      {next ? (
        <>
          <a
            href={href(next.href)}
            className="group mt-10 flex items-center gap-4 rounded-xl border border-accent/30 bg-accent-soft p-5 transition-colors hover:border-accent/60"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-accent text-accent-ink">
              <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
                <path d="M8 5v14l11-7z" />
              </svg>
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-medium uppercase tracking-wide text-accent">
                {started ? "Continue where you left off" : "Start here"}
              </span>
              <span className="mt-0.5 block truncate font-semibold">{next.label}</span>
              <span className="block text-sm text-muted">{next.detail}</span>
            </span>
            <span className="ml-auto hidden shrink-0 text-sm font-medium text-accent group-hover:underline sm:block">
              Open →
            </span>
          </a>
          {/* Shortcuts are only useful if people find out they exist. This is the one place
              every learner passes, so the hint lives here as well as in the footer. */}
          <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-faint">
            Looking for something specific?
            <button
              type="button"
              onClick={() => emit(OPEN_SEARCH)}
              className="inline-flex items-center gap-1.5 text-accent hover:underline"
            >
              Search the roadmap
            </button>
            <span className="hidden sm:inline">
              or press <kbd className="kbd">/</kbd>. Press <kbd className="kbd">?</kbd> for all shortcuts.
            </span>
          </p>
        </>
      ) : (
        <div className="mt-10 rounded-xl border border-line bg-raised p-5">
          <p className="font-semibold">Everything is complete. 🎉</p>
          <p className="mt-1 text-sm text-muted">
            All eight phases are ticked off. Time to build something of your own.
          </p>
        </div>
      )}

      {/* ---- The plan: how much is left, and the pace it takes ---- */}
      <SprintPanel phases={phases} />

      {/* ---- The chosen stack, and the way to change it ---- */}
      <a
        href={href("/path")}
        className="group mt-4 flex flex-col gap-1 rounded-xl border border-line bg-raised px-5 py-4 transition-colors hover:border-line-strong sm:flex-row sm:items-center sm:gap-6"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Your path</span>
          <span className="mt-0.5 block text-sm text-muted">
            {pathNames(choices, resolvePath(choices, state.path)).join(", ")}
          </span>
        </span>
        <span className="shrink-0 text-sm font-medium text-accent group-hover:underline">
          Choose your cloud, language and tools →
        </span>
      </a>

      {/* ---- Phase 1 topic strip: what have I done, what remains ---- */}
      <section className="mt-14">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-xl font-semibold tracking-tight">Phase 1 · Part A</h2>
          <a
            href={href("/phases/01-foundations")}
            className="text-sm text-accent hover:underline"
          >
            Phase overview →
          </a>
        </div>
        <p className="mt-1 text-sm text-muted">
          Twelve topics. Read, then make the tests pass — in the browser.
        </p>

        <ul className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {topics.map((topic) => {
            const progress = topicProgress(topic, state);
            return (
              <li key={topic.id}>
                <a
                  href={href(`/learn/${topic.lessonSlug}`)}
                  className="card-interactive flex h-full flex-col gap-2.5 rounded-lg border border-line bg-raised p-4"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 font-mono text-xs text-faint">{topic.number}</span>
                    <span className="flex-1 font-medium leading-snug">{topic.title}</span>
                    {progress.status === "complete" ? (
                      <svg
                        viewBox="0 0 24 24"
                        className="size-4 shrink-0 text-done"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        aria-label="Complete"
                      >
                        <path d="M4 12.5l5.5 5.5L20 6.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    ) : null}
                  </div>
                  <ProgressBar percent={progress.percent} status={progress.status} />
                  <div className="flex items-center justify-between text-xs text-faint">
                    <span className="tabular-nums">
                      {progress.testedOut ? "tested out" : `${progress.done}/${progress.total} drills`}
                    </span>
                    {topic.graded ? null : <span>self-assessed</span>}
                  </div>
                </a>
              </li>
            );
          })}
        </ul>
      </section>

      {/* ---- All eight phases: the whole journey ---- */}
      {/* `id` is where the header's "Roadmap" link lands. */}
      <section id="roadmap" className="mt-16 scroll-mt-20">
        <h2 className="text-xl font-semibold tracking-tight">The roadmap</h2>
        <p className="mt-1 text-sm text-muted">
          The order is a recommendation. Start anywhere: every phase tracks its own parts and
          exit criteria, and Phase 1 also counts its drills.
        </p>

        <ul className="mt-5 grid gap-4 md:grid-cols-2">
          {phases.map((phase) => {
            const progress = phaseProgress(phase.slug, phase.counts, state);
            // Marking the phase you are in saves reading eight status pills to find it.
            const isCurrent = hydrated && phase.slug === current;
            return (
              <li key={phase.slug}>
                <a
                  href={href(`/phases/${phase.slug}`)}
                  aria-current={isCurrent ? "step" : undefined}
                  className={`card-interactive flex h-full flex-col rounded-xl border bg-raised p-5 ${
                    isCurrent ? "border-accent/50 ring-1 ring-accent/20" : "border-line"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`grid size-9 shrink-0 place-items-center rounded-lg font-mono text-sm font-semibold ${
                        isCurrent ? "bg-accent text-accent-ink" : "bg-sunken text-muted"
                      }`}
                    >
                      {phase.number}
                    </span>
                    <h3 className="flex-1 font-semibold leading-tight">{phase.title}</h3>
                    {isCurrent ? (
                      <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent">
                        You are here
                      </span>
                    ) : (
                      <StatusPill status={progress.status} />
                    )}
                  </div>

                  {phase.goal ? (
                    <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-muted">
                      {phase.goal}
                    </p>
                  ) : null}

                  <div className="mt-auto pt-4">
                    <ProgressBar percent={progress.percent} status={progress.status} />
                    <div className="mt-2 flex items-center justify-between gap-3 text-xs text-faint">
                      <span className="tabular-nums">{describeBreakdown(progress)}</span>
                      {shortEffort(phase.effort) ? (
                        <span className="shrink-0">{shortEffort(phase.effort)}</span>
                      ) : null}
                    </div>
                  </div>
                </a>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
