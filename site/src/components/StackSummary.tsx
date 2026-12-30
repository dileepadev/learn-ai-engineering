import { resolvePath, stackFor, type StackRow } from "../lib/choices.ts";
import type { Choices } from "../lib/choicesSchema.ts";
import { href } from "../lib/href.ts";
import { useProgress } from "../lib/useProgress.ts";

/** One group of "what it is for, what you use" rows. */
function Rows({ title, rows }: { title: string; rows: StackRow[] }) {
  if (rows.length === 0) return null;
  return (
    <div>
      <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{title}</h3>
      <dl className="mt-2 grid gap-x-8 sm:grid-cols-2">
        {rows.map((row) => (
          <div key={row.area} className="flex items-baseline justify-between gap-4 border-b border-line py-1.5 text-sm">
            <dt className="text-muted">{row.area}</dt>
            <dd className="text-right">
              <a href={row.url} className="font-medium text-ink hover:text-accent hover:underline">
                {row.name}
              </a>
              {row.was ? <span className="block text-xs text-muted">was {row.was}</span> : null}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * The learner's own stack, as chosen on `/path`.
 *
 * The server renders the recommended path, which is also what a new learner has. Anyone who
 * picked something else sees their own names as soon as the page hydrates.
 */
export function StackSummary({ choices }: { choices: Choices }) {
  const path = resolvePath(choices, useProgress().path);
  const stack = stackFor(choices, path);
  const language = choices.languages.find(({ id }) => id === path.language)!.name;
  const cloud = choices.clouds.find(({ id }) => id === path.cloud)!.name;

  return (
    <div className="space-y-5">
      <Rows title="Tools" rows={stack.tools} />
      <Rows title={language} rows={stack.language} />
      <Rows title={cloud} rows={stack.cloud} />
    </div>
  );
}

/** The same stack cut down to one phase, folded so the phase itself stays the first thing read. */
export function PhaseStack({ choices }: { choices: Choices }) {
  const path = resolvePath(choices, useProgress().path);
  const { tools, language, cloud } = stackFor(choices, path);
  const names = [...tools, ...language, ...cloud].map((row) => row.name);

  return (
    <details className="toc-disclosure mt-5 rounded-xl border border-line bg-raised">
      <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Your stack for this phase</span>
          <span className="mt-0.5 block truncate text-sm text-muted">{names.join(", ")}</span>
        </span>
        <svg
          viewBox="0 0 24 24"
          className="toc-chevron size-4 shrink-0 text-muted transition-transform"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          aria-hidden="true"
        >
          <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="border-t border-line px-5 py-4">
        <StackSummary choices={choices} />
        <p className="mt-4 text-sm text-muted">
          {path.language === "python"
            ? "The steps below use the recommended tools. Yours do the same jobs."
            : "The steps below are written for Python. Yours do the same jobs in TypeScript."}{" "}
          <a href={href("/path")} className="font-medium text-accent hover:underline">
            Change your path
          </a>
        </p>
      </div>
    </details>
  );
}
