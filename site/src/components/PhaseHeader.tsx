import { useProgress, useHydrated } from "../lib/useProgress.ts";
import { describeBreakdown, phaseProgress, sectionProgress, type PhaseCounts } from "../lib/curriculum.ts";
import { ProgressBar } from "./ProgressRing.tsx";
import { StatusIcon } from "./StatusIcon.tsx";
import { Breadcrumbs } from "./Breadcrumbs.tsx";
import { Celebration } from "./Celebration.tsx";

interface PhaseHeaderProps {
  slug: string;
  number: string;
  title: string;
  goal?: string;
  youBuild?: string;
  effort?: string;
  freePath: string;
  paidCost: string;
  counts: PhaseCounts;
}

/**
 * The masthead of a phase page.
 *
 * The header lines (goal, what you build, effort, free path, paid cost) are hoisted out of
 * the markdown by the loader and shown as structured facts: they are what you want to know
 * before deciding whether to start a phase.
 */
export function PhaseHeader({
  slug,
  number,
  title,
  goal,
  youBuild,
  effort,
  freePath,
  paidCost,
  counts,
}: PhaseHeaderProps) {
  const state = useProgress();
  const hydrated = useHydrated();
  const progress = phaseProgress(slug, counts, state);
  const sections = sectionProgress(counts, state);
  const facts: [label: string, text: string | undefined][] = [
    ["Goal", goal],
    ["You build", youBuild],
    ["Effort", effort],
    ["Free path", freePath],
    ["Paid cost", paidCost],
  ];

  return (
    <header>
      <Breadcrumbs
        items={[
          { label: "Dashboard", route: "/" },
          { label: "Roadmap", route: "/#roadmap" },
          { label: `Phase ${Number(number)}` },
        ]}
      />

      <p className="mt-5 font-mono text-sm text-accent">Phase {number}</p>
      <h1 className="mt-1.5 text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>

      <dl className="mt-6 space-y-3 rounded-xl border border-line bg-raised p-5 text-base">
        {facts.map(([label, text]) =>
          text ? (
            <div key={label} className="flex flex-col gap-1 sm:flex-row sm:gap-3">
              <dt className="w-24 shrink-0 font-medium text-faint">{label}</dt>
              <dd className="leading-relaxed text-muted">{text}</dd>
            </div>
          ) : null,
        )}
      </dl>

      {hydrated && progress.total > 0 ? (
        <div className="mt-5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
            <span className="font-medium">Progress · {progress.percent}%</span>
            <span className="tabular-nums text-muted">{describeBreakdown(progress)}</span>
          </div>
          <ProgressBar percent={progress.percent} status={progress.status} />
          <p className="mt-2 text-xs text-faint">
            Tick each part below as you cover it. Every bullet, project step, and resource
            counts, and each section has a one-click “mark section done”.
          </p>
        </div>
      ) : null}

      {/* The phase at a glance. Sections can be done in any order, so each is a way in. */}
      {sections.length > 0 ? (
        <nav aria-label="Sections of this phase" className="mt-5">
          <ul className="grid gap-2 sm:grid-cols-2">
            {sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.anchor}`}
                  className="flex h-full items-start gap-2.5 rounded-lg border border-line bg-raised px-3 py-2 text-sm leading-snug transition-colors hover:border-line-strong"
                >
                  <StatusIcon status={hydrated ? section.status : null} className="mt-0.5 size-4" />
                  <span className="min-w-0 flex-1">{section.title}</span>
                  <span className="mt-px shrink-0 text-xs tabular-nums text-muted">
                    {hydrated ? `${section.done}/${section.total}` : section.total}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      <Celebration status={progress.status} hydrated={hydrated} message={`Phase ${Number(number)} complete. Well done!`} />
    </header>
  );
}
