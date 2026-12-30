import type { ReactNode } from "react";
import { resolvePath, toolLink, worksIn } from "../lib/choices.ts";
import type { Choices } from "../lib/choicesSchema.ts";
import { resetPath, setPathChoice, setToolChoice } from "../lib/progress.ts";
import { useProgress } from "../lib/useProgress.ts";
import { StackSummary } from "./StackSummary.tsx";

interface OptionProps {
  group: string;
  id: string;
  name: string;
  summary: string;
  recommended?: boolean;
  checked: boolean;
  /** Why it cannot be picked right now, if it cannot. */
  unavailable?: string;
  onPick: () => void;
}

/**
 * One option as a card around a real radio button, so arrow keys, screen readers and forced
 * colours all work without any code here.
 */
function Option({ group, id, name, summary, recommended, checked, unavailable, onPick }: OptionProps) {
  return (
    <label
      className={`flex h-full gap-3 rounded-lg border p-4 transition-colors ${
        checked ? "border-accent bg-accent-soft" : "border-line bg-raised"
      } ${unavailable ? "cursor-not-allowed" : "hover:border-line-strong"}`}
    >
      <input
        type="radio"
        name={group}
        value={id}
        checked={checked}
        disabled={Boolean(unavailable)}
        onChange={onPick}
        className="mt-1 size-4 shrink-0 accent-accent"
      />
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={`font-semibold ${unavailable ? "text-muted" : ""}`}>{name}</span>
          {recommended ? <Tag>Recommended</Tag> : null}
          {unavailable ? <Tag>{unavailable}</Tag> : null}
        </span>
        <span className="mt-1 block text-sm leading-relaxed text-muted">{summary}</span>
      </span>
    </label>
  );
}

function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-xs font-medium text-muted">
      {children}
    </span>
  );
}

function Group({ title, hint, columns, children }: { title: string; hint?: string; columns: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="text-lg font-semibold tracking-tight">{title}</legend>
      {hint ? <p className="mt-1 text-sm text-muted">{hint}</p> : null}
      <div className={`mt-3 grid gap-3 ${columns}`}>{children}</div>
    </fieldset>
  );
}

/** "Used in Phases 6 to 8" for a run, "Used in Phases 5 and 8" for separate ones. */
function phaseList(phases: number[]): string {
  const first = phases[0]!;
  const last = phases.at(-1)!;
  if (phases.length === 1) return `Used in Phase ${first}`;
  const isRun = phases.length > 2 && last - first === phases.length - 1;
  return `Used in Phases ${isRun ? `${first} to ${last}` : new Intl.ListFormat("en").format(phases.map(String))}`;
}

/** The `/path` page: pick a language, a cloud and one tool per category. Saved as you click. */
export function PathPicker({ choices }: { choices: Choices }) {
  const saved = useProgress().path;
  const path = resolvePath(choices, saved);
  const isDefault = !saved.cloud && !saved.language && Object.keys(saved.tools).length === 0;

  return (
    <>
      <div className="space-y-10">
        <Group
          title="Language"
          hint="Whichever you pick, the phase docs and the drills in your browser stay in Python. TypeScript changes the tools you are shown, not the lessons."
          columns="sm:grid-cols-2"
        >
          {choices.languages.map((language) => (
            <Option
              key={language.id}
              group="language"
              {...language}
              checked={path.language === language.id}
              onPick={() => setPathChoice("language", language.id)}
            />
          ))}
        </Group>

        <Group
          title="Cloud"
          hint="Phase 7 deploys to it. The three offer the same building blocks under different names."
          columns="md:grid-cols-3"
        >
          {choices.clouds.map((cloud) => (
            <Option
              key={cloud.id}
              group="cloud"
              id={cloud.id}
              name={cloud.name}
              recommended={cloud.recommended}
              summary={`${cloud.summary} Free to start: ${cloud.free}`}
              checked={path.cloud === cloud.id}
              onPick={() => setPathChoice("cloud", cloud.id)}
            />
          ))}
        </Group>

        {choices.tools.map((category) => (
          <Group
            key={category.id}
            title={category.name}
            hint={phaseList(category.phases)}
            columns="sm:grid-cols-2"
          >
            {category.options.map((option) => {
              const link = toolLink(choices, option, path);
              const only = choices.languages.find(({ id }) => id === option.languages?.[0])?.name;
              return (
                <Option
                  key={option.id}
                  group={category.id}
                  id={option.id}
                  name={option.cloudService ? `${option.name} (${link.name})` : link.name}
                  summary={option.summary}
                  recommended={option.recommended}
                  unavailable={worksIn(option, path.language) ? undefined : `${only} only`}
                  checked={path.tools[category.id] === option.id}
                  onPick={() => setToolChoice(category.id, option.id)}
                />
              );
            })}
          </Group>
        ))}
      </div>

      <section aria-labelledby="your-stack" className="mt-12 rounded-xl border border-line bg-raised p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="your-stack" className="text-xl font-semibold tracking-tight">
            Your stack
          </h2>
          {isDefault ? null : (
            <button
              type="button"
              onClick={resetPath}
              className="rounded-md border border-line px-3 py-1.5 text-sm font-medium transition-colors hover:border-line-strong hover:bg-sunken"
            >
              Use the recommended path
            </button>
          )}
        </div>
        <p className="mb-5 mt-1 text-sm text-muted">
          Saved in this browser with your progress. Every phase page shows the part it needs.
        </p>
        <StackSummary choices={choices} />
      </section>
    </>
  );
}
