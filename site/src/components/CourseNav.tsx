import { useEffect, useRef, useState } from "react";
import { href, isSamePath as samePath } from "../lib/href.ts";
import { useHydrated, useProgress } from "../lib/useProgress.ts";
import { usePhaseCounts } from "../lib/phaseCounts.ts";
import {
  NO_COUNTS,
  PHASE_WITH_LESSONS,
  phaseProgress,
  sectionProgress,
  topicProgress,
  topics,
  type Status,
} from "../lib/curriculum.ts";
import { StatusIcon } from "./StatusIcon.tsx";

/** What the nav needs about a phase. Titles and links only: counts come from `usePhaseCounts`. */
export interface NavPhase {
  slug: string;
  number: string;
  title: string;
}

interface CourseNavProps {
  phases: NavPhase[];
  /** The current page's path, base included, without a trailing slash. */
  currentPath: string;
  /**
   * Prefix for element ids. The nav can appear twice on one page (sidebar and mobile menu)
   * and ids must stay unique, or `aria-labelledby` points at the wrong label.
   */
  idPrefix: string;
}

/** One nested row: a Part A topic, a section of a phase doc, or its exit criteria. */
function NestedLink({
  route,
  current,
  status,
  label,
  number,
  tally,
}: {
  route: string;
  current: boolean;
  status: Status | null;
  label: string;
  number?: string;
  tally?: string;
}) {
  return (
    <li>
      <a
        href={href(route)}
        aria-current={current ? "page" : undefined}
        className={`flex items-start gap-2 rounded-md px-2 py-1 text-xs leading-snug transition-colors ${
          current ? "bg-accent-soft font-medium text-ink" : "text-muted hover:bg-sunken hover:text-ink"
        }`}
      >
        <StatusIcon status={status} className="mt-0.5 size-3.5" />
        {number ? <span className="font-mono text-[0.8125rem] text-muted">{number}</span> : null}
        <span className="min-w-0 flex-1">{label}</span>
        {tally ? <span className="shrink-0 tabular-nums text-muted">{tally}</span> : null}
      </a>
    </li>
  );
}

/**
 * The whole course as a tree: eight phases, each opening into its sections, with Phase 1's
 * twelve topics nested under it as well.
 *
 * Answers "where am I, and what's around me?" from any reading page, which is what the
 * old header (a "Phases" link that always opened Phase 1) could not. Every phase can be
 * opened from anywhere, because phases can be worked in any order; the one you are on opens
 * by itself, so the list stays short.
 *
 * Sections come from `usePhaseCounts`, which is empty until hydration, so a phase's sections
 * appear with its progress rather than before it.
 *
 * Group labels are `<p>` + `aria-labelledby`, not headings. Headings here would land
 * before each page's `<h1>` in the outline, which the page audit rejects.
 */
export function CourseNav({ phases, currentPath, idPrefix }: CourseNavProps) {
  const state = useProgress();
  const hydrated = useHydrated();
  const counts = usePhaseCounts();

  const onLesson = topics.some((topic) => samePath(currentPath, href(`/learn/${topic.lessonSlug}`)));
  const pagePhase = onLesson
    ? PHASE_WITH_LESSONS
    : phases.find((phase) => samePath(currentPath, href(`/phases/${phase.slug}`)))?.slug;
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(pagePhase ? [pagePhase] : []));
  const toggle = (slug: string): void =>
    setOpen((previous) => {
      const next = new Set(previous);
      if (!next.delete(slug)) next.add(slug);
      return next;
    });

  // Bring the current page into view inside the sidebar's own scroll area. The scroll
  // offset is set directly rather than with `scrollIntoView()`, which would also scroll
  // the window and make the page jump on load.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    const scroller = nav?.closest<HTMLElement>("[data-scroll-container]");
    if (!active || !scroller) return;
    const offset = active.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    if (offset < 0 || offset > scroller.clientHeight - 48) {
      scroller.scrollTop += offset - scroller.clientHeight / 3;
    }
  }, []);

  const labelId = `${idPrefix}-course-label`;

  return (
    <nav ref={navRef} aria-labelledby={labelId} className="text-sm">
      <p id={labelId} className="px-2 pb-2 text-xs font-semibold uppercase tracking-wider text-muted">
        Roadmap
      </p>
      <ol className="space-y-0.5">
        {phases.map((phase) => {
          const route = `/phases/${phase.slug}`;
          const current = samePath(currentPath, href(route));
          const phaseCounts = counts[phase.slug] ?? NO_COUNTS;
          const progress = phaseProgress(phase.slug, phaseCounts, state);
          const { criteria } = progress.breakdown;
          const isOpen = open.has(phase.slug);
          const panelId = `${idPrefix}-${phase.slug}`;

          return (
            <li key={phase.slug}>
              <div className="flex items-start gap-1">
                <a
                  href={href(route)}
                  aria-current={current ? "page" : undefined}
                  className={`flex min-w-0 flex-1 items-start gap-2.5 rounded-md px-2 py-1.5 leading-snug transition-colors ${
                    current
                      ? "bg-accent-soft font-medium text-ink"
                      : "text-muted hover:bg-sunken hover:text-ink"
                  }`}
                >
                  {/* Titles wrap rather than truncate: "Prompt Engineering & Struct…" hid the
                      half of the name that says what the phase is. Icon and number sit on
                      the first line, so a two-line title still reads as one row. */}
                  <StatusIcon status={hydrated ? progress.status : null} className="mt-0.5 size-4" />
                  <span className="mt-px font-mono text-xs text-muted">{phase.number}</span>
                  <span className="min-w-0">{phase.title}</span>
                </a>
                <button
                  type="button"
                  onClick={() => toggle(phase.slug)}
                  aria-expanded={isOpen}
                  aria-controls={isOpen ? panelId : undefined}
                  aria-label={`${isOpen ? "Hide" : "Show"} what is in Phase ${Number(phase.number)}`}
                  className="grid size-8 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-sunken hover:text-ink"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className={`size-3.5 transition-transform ${isOpen ? "rotate-90" : ""}`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    aria-hidden="true"
                  >
                    <path d="M9 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>

              {isOpen ? (
                <div id={panelId} className="ml-[1.1rem] mt-0.5 border-l border-line pl-2">
                  {phase.slug === PHASE_WITH_LESSONS ? (
                    <>
                      <p className="px-2 pb-1 pt-1.5 text-[0.8125rem] font-medium text-muted">Part A topics</p>
                      <ol className="space-y-0.5">
                        {topics.map((topic) => (
                          <NestedLink
                            key={topic.id}
                            route={`/learn/${topic.lessonSlug}`}
                            current={samePath(currentPath, href(`/learn/${topic.lessonSlug}`))}
                            status={hydrated ? topicProgress(topic, state).status : null}
                            number={topic.number}
                            label={topic.title}
                          />
                        ))}
                      </ol>
                      <p className="px-2 pb-1 pt-3 text-[0.8125rem] font-medium text-muted">Phase sections</p>
                    </>
                  ) : null}
                  <ol className="space-y-0.5">
                    {sectionProgress(phaseCounts, state).map((section) => (
                      <NestedLink
                        key={section.id}
                        route={`${route}#${section.anchor}`}
                        current={false}
                        status={section.status}
                        label={section.title}
                        tally={`${section.done}/${section.total}`}
                      />
                    ))}
                    {criteria.total > 0 ? (
                      <NestedLink
                        route={`${route}#exit-criteria`}
                        current={false}
                        status={
                          criteria.done === criteria.total
                            ? "complete"
                            : criteria.done > 0
                              ? "in-progress"
                              : "upcoming"
                        }
                        label="Exit criteria"
                        tally={`${criteria.done}/${criteria.total}`}
                      />
                    ) : null}
                  </ol>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
