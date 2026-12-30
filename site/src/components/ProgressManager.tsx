import { useEffect, useMemo, useRef, useState } from "react";
import { href } from "../lib/href.ts";
import { useProgress, useHydrated } from "../lib/useProgress.ts";
import {
  acceptWording,
  exportState,
  forgetTicks,
  importState,
  rememberWording,
  resetAll,
  setCriterion,
  setPart,
  type ProgressState,
} from "../lib/progress.ts";
import {
  criterionKey,
  describeBreakdown,
  nextUp,
  overallProgress,
  PHASE_WITH_LESSONS,
  phaseProgress,
  retiredTicks,
  sectionProgress,
  topics,
  topicProgress,
  TOTAL_EXERCISES,
} from "../lib/curriculum.ts";
import { wordsOf } from "../lib/parts.ts";
import type { PhaseMeta } from "./Dashboard.tsx";
import { Breadcrumbs } from "./Breadcrumbs.tsx";
import { ProgressBar, ProgressRing } from "./ProgressRing.tsx";
import { StatusIcon } from "./StatusIcon.tsx";

/** A phase plus the wording of everything in it. Only this page needs the wording. */
export interface PhaseDetail extends PhaseMeta {
  /** Part key to its text. */
  partText: Record<string, string>;
  /** Exit criteria as plain text, in document order (their key is their position). */
  criteriaText: string[];
  criteriaHeading: string;
}

/**
 * The progress page: how far along you are, down to the item, and how to back it up.
 *
 * It began as an export/import/reset page and showed four totals, so people who came to
 * *see* their progress found settings instead. It now leads with the answer to "how am I
 * doing?" and then shows its working: the headline is a sum of three figures, each phase
 * opens into its sections, and each section into the items that were counted. Ticks that no
 * longer count are listed by name instead of being left as an unexplained difference.
 *
 * There is no account system by design, which means progress lives in one browser's
 * localStorage and a cleared cache takes it with it. A download button is the whole
 * backup story, so it needs to be obvious and it needs to round-trip exactly.
 */
interface ProgressManagerProps {
  /** All eight phases with their items, from build time. */
  phases: PhaseDetail[];
}

export function ProgressManager({ phases }: ProgressManagerProps) {
  const state = useProgress();
  const hydrated = useHydrated();
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const counts = Object.fromEntries(phases.map((phase) => [phase.slug, phase.counts]));
  const overall = overallProgress(state, counts);
  const next = nextUp(state, phases.map((phase) => phase.slug), counts);

  // Summed from the per-phase figures shown below, so the totals cannot disagree with them.
  const tallies = phases.map((phase) => phaseProgress(phase.slug, phase.counts, state).breakdown);
  const partsDone = tallies.reduce((sum, { parts }) => sum + parts.done, 0);
  const partsTotal = tallies.reduce((sum, { parts }) => sum + parts.total, 0);
  const criteriaDone = tallies.reduce((sum, { criteria }) => sum + criteria.done, 0);
  const criteriaTotal = tallies.reduce((sum, { criteria }) => sum + criteria.total, 0);

  // A tested-out topic's drills count, but they were never run, so they are named apart.
  const topicTallies = topics.map((topic) => topicProgress(topic, state));
  const drillsPassed = topicTallies.reduce((sum, t) => (t.testedOut ? sum : sum + t.done), 0);
  const drillsTestedOut = topicTallies.reduce((sum, t) => (t.testedOut ? sum + t.done : sum), 0);

  // Every current item's wording by key, for `rememberWording` and the reworded check.
  const currentText = useMemo(() => {
    const text: Record<string, string> = {};
    for (const phase of phases) {
      Object.assign(text, phase.partText);
      phase.criteriaText.forEach((criterion, i) => {
        text[criterionKey(phase.slug, i)] = criterion;
      });
    }
    return text;
  }, [phases]);
  useEffect(() => rememberWording(currentText), [currentText, state]);

  const download = (): void => {
    const blob = new Blob([exportState()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const stamp = new Date().toISOString().slice(0, 10);
    link.download = `learn-ai-engineering-progress-${stamp}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setMessage({ tone: "ok", text: "Progress file downloaded." });
  };

  const upload = async (file: File): Promise<void> => {
    const text = await file.text();
    if (importState(text)) {
      setMessage({ tone: "ok", text: "Progress restored from file." });
    } else {
      setMessage({ tone: "bad", text: "That file is not a valid progress export." });
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <Breadcrumbs items={[{ label: "Dashboard", route: "/" }, { label: "Your progress" }]} />
      <h1 className="mt-5 text-3xl font-bold tracking-tight">Your progress</h1>

      {/* ---- The answer first: how far along am I, and what next ---- */}
      <section
        aria-label="Overall progress"
        className="mt-6 flex flex-col items-center gap-6 rounded-xl border border-line bg-raised p-6 sm:flex-row"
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
        <div className="min-w-0 text-center sm:text-left">
          <p className="text-lg font-semibold">
            {hydrated ? `${overall.done} of ${overall.total} items complete` : "Loading your progress…"}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Every skill, project step, and resource you tick counts, as do exit criteria and,
            in Phase 1, each drill you pass.
          </p>
          {hydrated && next ? (
            <a
              href={href(next.href)}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition-colors hover:bg-accent-hover"
            >
              {overall.done > 0 ? "Continue" : "Start"}: {next.label} →
            </a>
          ) : null}
        </div>
      </section>

      {/* ---- The working behind the headline number ---- */}
      <section className="mt-10" aria-labelledby="details">
        <h2 id="details" className="text-xl font-semibold tracking-tight">
          How that adds up
        </h2>
        <dl className="mt-4 divide-y divide-line rounded-xl border border-line bg-raised px-5">
          <SumRow label="Parts" note="skills, project steps, and resources ticked" done={partsDone} total={partsTotal} ready={hydrated} />
          <SumRow label="Exit criteria" note="what you can do unaided" done={criteriaDone} total={criteriaTotal} ready={hydrated} />
          <SumRow
            label="Phase 1 drills"
            note={
              hydrated && drillsTestedOut > 0
                ? `${drillsPassed} passed, ${drillsTestedOut} in topics you tested out of`
                : "passed in your browser or tested out of"
            }
            done={drillsPassed + drillsTestedOut}
            total={TOTAL_EXERCISES}
            ready={hydrated}
          />
          <SumRow label="Total" done={overall.done} total={overall.total} ready={hydrated} strong />
        </dl>
      </section>

      {/* ---- Each phase, down to the item ---- */}
      <section className="mt-10" aria-labelledby="by-phase">
        <h2 id="by-phase" className="text-xl font-semibold tracking-tight">
          By phase
        </h2>
        <p className="mt-1 text-sm text-muted">
          Open a phase to see every item behind its number. You can tick them here too.
        </p>
        <ol className="mt-4 space-y-3">
          {phases.map((phase) => (
            <li key={phase.slug}>
              <PhaseBreakdown phase={phase} state={state} ready={hydrated} />
            </li>
          ))}
        </ol>
      </section>

      {hydrated ? <ChangedItems phases={phases} state={state} currentText={currentText} /> : null}

      {/* ---- Keeping it safe ---- */}
      <section className="mt-12" aria-labelledby="backup">
        <h2 id="backup" className="text-xl font-semibold tracking-tight">
          Back up or reset
        </h2>
        <p className="mt-2 leading-relaxed text-muted">
          Everything you do is stored in this browser only. There is no account and nothing is
          sent anywhere. That also means clearing site data erases it, so export a copy if
          you care about it.
        </p>

        <div className="mt-5 space-y-3">
          <button
            type="button"
            onClick={download}
            className="w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-ink transition-colors hover:bg-accent-hover"
          >
            Export progress as JSON
          </button>

          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="w-full rounded-lg border border-line bg-raised px-4 py-2.5 text-sm font-semibold transition-colors hover:border-line-strong"
          >
            Import from a file
          </button>
          {/*
            Visually hidden and driven by the button above, but it is still a real form
            control in the accessibility tree — so it needs its own name.
          */}
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            aria-label="Choose a progress JSON file to import"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void upload(file);
              event.target.value = "";
            }}
          />
        </div>

        {message ? (
          <p
            className={`mt-4 rounded-lg border p-3 text-sm ${
              message.tone === "ok"
                ? "border-done/60 text-ink"
                : "border-danger/50 text-danger"
            }`}
            role="status"
          >
            {message.text}
          </p>
        ) : null}

        <div className="mt-8 rounded-xl border border-danger/30 p-5">
          <h3 className="font-semibold">Reset everything</h3>
          <p className="mt-1 text-sm text-muted">
            Clears every tick, drill, draft, and choice. This cannot be undone, so export first
            if you might want it back.
          </p>
          {confirmingReset ? (
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  resetAll();
                  setConfirmingReset(false);
                  setMessage({ tone: "ok", text: "All progress cleared." });
                }}
                className="rounded-lg bg-danger px-4 py-2 text-sm font-semibold text-danger-ink transition-opacity hover:opacity-90"
              >
                Yes, erase everything
              </button>
              <button
                type="button"
                onClick={() => setConfirmingReset(false)}
                className="rounded-lg border border-line px-4 py-2 text-sm font-medium transition-colors hover:bg-sunken"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingReset(true)}
              className="mt-4 rounded-lg border border-danger/40 px-4 py-2 text-sm font-medium text-danger transition-colors hover:bg-danger/10"
            >
              Reset all progress
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

function SumRow({
  label,
  note,
  done,
  total,
  ready,
  strong = false,
}: {
  label: string;
  note?: string;
  done: number;
  total: number;
  ready: boolean;
  strong?: boolean;
}) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-3 ${strong ? "font-semibold" : ""}`}>
      <dt>
        {label}
        {note ? <span className="block text-sm font-normal text-muted">{note}</span> : null}
      </dt>
      <dd className="shrink-0 tabular-nums">
        {ready ? done : "…"} <span className="font-normal text-muted">/ {total}</span>
      </dd>
    </div>
  );
}

/** A checkbox row. The same store key as the box on the phase page, so both always agree. */
function ItemRow({
  text,
  checked,
  onChange,
}: {
  text: string;
  checked: boolean;
  onChange: (done: boolean) => void;
}) {
  return (
    <li>
      <label className="flex items-start gap-3 rounded-md px-2 py-1.5 text-sm leading-relaxed transition-colors hover:bg-sunken">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          className="mt-1 size-4 shrink-0 accent-accent"
        />
        <span className={checked ? "text-muted" : ""}>{text}</span>
      </label>
    </li>
  );
}

/**
 * One phase: its bar, and on demand every section and item that makes up its number.
 *
 * The items are rendered only while the phase is open. All eight at once would be some 280
 * checkboxes on a page most visits only glance at.
 */
function PhaseBreakdown({ phase, state, ready }: { phase: PhaseDetail; state: ProgressState; ready: boolean }) {
  const [open, setOpen] = useState(false);
  const progress = phaseProgress(phase.slug, phase.counts, state);
  const { criteria } = progress.breakdown;

  return (
    <details
      className="group rounded-xl border border-line bg-raised"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer list-none rounded-xl p-4 transition-colors hover:bg-sunken/60">
        <span className="flex items-start gap-3">
          <StatusIcon status={ready ? progress.status : null} className="mt-0.5 size-5" />
          <span className="mt-0.5 font-mono text-sm text-muted">{phase.number}</span>
          <span className="min-w-0 flex-1 font-medium">{phase.title}</span>
          <span className="font-semibold tabular-nums">{ready ? `${progress.percent}%` : "…"}</span>
          <svg
            viewBox="0 0 24 24"
            className="mt-1 size-4 shrink-0 text-muted transition-transform group-open:rotate-180"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            aria-hidden="true"
          >
            <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <ProgressBar
          className="mt-3"
          label={`${phase.title} progress`}
          percent={ready ? progress.percent : 0}
          status={ready ? progress.status : "upcoming"}
        />
        <span className="mt-2 block text-sm tabular-nums text-muted">
          {ready ? describeBreakdown(progress) : " "}
        </span>
      </summary>

      {open && ready ? (
        <div className="space-y-6 border-t border-line p-4">
          <a href={href(`/phases/${phase.slug}`)} className="block px-2 text-sm font-medium text-accent hover:underline">
            Open Phase {Number(phase.number)} →
          </a>

          {phase.slug === PHASE_WITH_LESSONS ? (
            <section aria-label="Part A drills">
              <SectionTitle title="Part A drills" tally={progress.breakdown.drills} />
              <ul className="mt-1">
                {topics.map((topic) => {
                  const topicState = topicProgress(topic, state);
                  return (
                    <li key={topic.id}>
                      <a
                        href={href(`/learn/${topic.lessonSlug}`)}
                        className="flex items-start gap-3 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-sunken"
                      >
                        <StatusIcon status={topicState.status} className="mt-0.5 size-4" />
                        <span className="min-w-0 flex-1">{topic.title}</span>
                        <span className="shrink-0 tabular-nums text-muted">
                          {topicState.testedOut
                            ? `tested out · ${topicState.total}`
                            : `${topicState.done}/${topicState.total}`}
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {sectionProgress(phase.counts, state).map((section) => (
            <section key={section.id} aria-label={section.title}>
              <SectionTitle
                title={section.title}
                tally={section}
                href={href(`/phases/${phase.slug}#${section.anchor}`)}
              />
              <ul className="mt-1">
                {phase.counts.parts
                  .filter((key) => key.split("/")[1] === section.id)
                  .map((key) => (
                    <ItemRow
                      key={key}
                      text={phase.partText[key] ?? ""}
                      checked={Boolean(state.parts[key])}
                      onChange={(done) => setPart(key, done, phase.partText[key])}
                    />
                  ))}
              </ul>
            </section>
          ))}

          {phase.criteriaText.length > 0 ? (
            <section aria-label={phase.criteriaHeading}>
              <SectionTitle
                title={phase.criteriaHeading}
                tally={criteria}
                href={href(`/phases/${phase.slug}#exit-criteria`)}
              />
              <ul className="mt-1">
                {phase.criteriaText.map((text, i) => {
                  const key = criterionKey(phase.slug, i);
                  return (
                    <ItemRow
                      key={key}
                      text={text}
                      checked={Boolean(state.criteria[key])}
                      onChange={(done) => setCriterion(key, done, text)}
                    />
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}
    </details>
  );
}

function SectionTitle({
  title,
  tally,
  href: target,
}: {
  title: string;
  tally?: { done: number; total: number };
  href?: string;
}) {
  return (
    <h3 className="flex items-baseline justify-between gap-3 px-2 text-sm font-semibold">
      {target ? (
        <a href={target} className="hover:underline">
          {title}
        </a>
      ) : (
        title
      )}
      {tally ? (
        <span className="shrink-0 font-normal tabular-nums text-muted">
          {tally.done}/{tally.total}
        </span>
      ) : null}
    </h3>
  );
}

/**
 * Ticks affected by an edit to the docs.
 *
 * Two kinds. A *retired* tick is on a part whose wording changed or that was removed: it no
 * longer counts, so it is named here with the way to clear it. A *reworded* criterion still
 * counts, because criteria are keyed by position, but the learner agreed to different words,
 * so they get to look again. Nothing is shown when neither applies.
 */
function ChangedItems({
  phases,
  state,
  currentText,
}: {
  phases: PhaseDetail[];
  state: ProgressState;
  currentText: Record<string, string>;
}) {
  const counts = Object.fromEntries(phases.map((phase) => [phase.slug, phase.counts]));
  const retired = retiredTicks(state, counts);
  const reworded = Object.keys(state.criteria).filter((key) => {
    const then = state.wording[key];
    const today = currentText[key];
    return then !== undefined && today !== undefined && wordsOf(then) !== wordsOf(today);
  });
  if (retired.length === 0 && reworded.length === 0) return null;

  const phaseName = (slug: string): string => {
    const phase = phases.find((candidate) => candidate.slug === slug);
    return phase ? `Phase ${Number(phase.number)}: ${phase.title}` : slug;
  };

  return (
    <section className="mt-10" aria-labelledby="changed">
      <h2 id="changed" className="text-xl font-semibold tracking-tight">
        Changed since you ticked them
      </h2>

      {retired.length > 0 ? (
        <div className="mt-4 rounded-xl border border-line bg-raised p-5">
          <p className="text-sm leading-relaxed text-muted">
            {retired.length === 1 ? "This item was" : `These ${retired.length} items were`} reworded
            or removed from the roadmap, so {retired.length === 1 ? "its tick no longer counts" : "their ticks no longer count"}.
            If the new version is still something you have done, tick it on the phase page.
          </p>
          <ul className="mt-4 space-y-3">
            {retired.map((tick) => (
              <li key={tick.key} className="flex items-start justify-between gap-4 text-sm">
                <span className="min-w-0">
                  <span className="block text-muted">{phaseName(tick.phase)}</span>
                  {tick.text ?? "An item from an earlier version (its wording was not saved)"}
                </span>
                <button
                  type="button"
                  onClick={() => forgetTicks([tick.key])}
                  aria-label={`Clear the tick for: ${tick.text ?? "an earlier item"}`}
                  className="shrink-0 rounded-md border border-line px-2.5 py-1 font-medium transition-colors hover:border-line-strong"
                >
                  Clear
                </button>
              </li>
            ))}
          </ul>
          {retired.length > 1 ? (
            <button
              type="button"
              onClick={() => forgetTicks(retired.map((tick) => tick.key))}
              className="mt-4 text-sm font-medium text-accent hover:underline"
            >
              Clear all {retired.length}
            </button>
          ) : null}
        </div>
      ) : null}

      {reworded.length > 0 ? (
        <div className="mt-4 rounded-xl border border-line bg-raised p-5">
          <p className="text-sm leading-relaxed text-muted">
            These exit criteria still count, but they say something different now. Check that
            they still hold.
          </p>
          <ul className="mt-4 space-y-4">
            {reworded.map((key) => (
              <li key={key} className="text-sm">
                <span className="block text-muted">{phaseName(key.split(".")[0] ?? "")}</span>
                <span className="block">Now: {currentText[key]}</span>
                <span className="mt-1 block text-muted">When you ticked it: {state.wording[key]}</span>
                <span className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => acceptWording(key, currentText[key] ?? "")}
                    className="rounded-md border border-line px-2.5 py-1 font-medium transition-colors hover:border-line-strong"
                  >
                    Still true
                  </button>
                  <button
                    type="button"
                    onClick={() => setCriterion(key, false)}
                    className="rounded-md border border-line px-2.5 py-1 font-medium transition-colors hover:border-line-strong"
                  >
                    Untick
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
