/**
 * "Choose your path": turning a learner's picks into the stack they see.
 *
 * Only picks are saved (`ProgressState.path`), never the result, so a tool renamed in
 * `choices.json` is renamed for everyone on the next visit. A pick that no longer exists, or
 * that does not work in the chosen language, quietly falls back to the recommended option:
 * it is always better to show a working stack than an error about a choice made months ago.
 */

import type { Choices } from "./choicesSchema.ts";
import type { PathSettings } from "./progress.ts";

export type CloudId = Choices["clouds"][number]["id"];
export type LanguageId = Choices["languages"][number]["id"];
export type ToolOption = Choices["tools"][number]["options"][number];

export interface ResolvedPath {
  cloud: CloudId;
  language: LanguageId;
  /** Tool category id to option id; every category is present. */
  tools: Record<string, string>;
}

export interface StackRow {
  /** What the tool is for: "Vector store", "Tests". */
  area: string;
  name: string;
  /** The name it had until recently, for readers of older posts and job ads. */
  was?: string;
  url: string;
}

function pick<T extends { id: string; recommended?: boolean }>(options: T[], id?: string): T {
  return (
    options.find((option) => option.id === id) ?? options.find((option) => option.recommended)!
  );
}

/** Whether a tool can be used from `language`. */
export function worksIn(option: ToolOption, language: LanguageId): boolean {
  return !option.languages || option.languages.includes(language);
}

/** The learner's picks with every gap filled by the recommended option. */
export function resolvePath(choices: Choices, settings: PathSettings): ResolvedPath {
  const language = pick(choices.languages, settings.language).id;
  return {
    cloud: pick(choices.clouds, settings.cloud).id,
    language,
    tools: Object.fromEntries(
      choices.tools.map((category) => {
        const chosen = pick(category.options, settings.tools[category.id]);
        const usable = worksIn(chosen, language) ? chosen : pick(category.options);
        return [category.id, usable.id];
      }),
    ),
  };
}

/** What an option is called on this path: TypeScript package, or the cloud's own service. */
export function toolLink(
  choices: Choices,
  option: ToolOption,
  path: Pick<ResolvedPath, "cloud" | "language">,
): Omit<StackRow, "area"> {
  const service = choices.cloudServices.find((candidate) => candidate.id === option.cloudService);
  if (service) return service[path.cloud];
  if (path.language === "typescript" && option.typescript) return option.typescript;
  return { name: option.name, url: option.url };
}

/** Language, cloud and tool names in one short list, for a one-line summary. */
export function pathNames(choices: Choices, path: ResolvedPath): string[] {
  const nameOf = (options: { id: string; name: string }[], id: string): string =>
    options.find((option) => option.id === id)!.name;
  const tools = stackFor(choices, path).tools.map((row) => row.name);
  return [
    ...new Set([nameOf(choices.languages, path.language), nameOf(choices.clouds, path.cloud), ...tools]),
  ];
}

export interface Stack {
  tools: StackRow[];
  language: StackRow[];
  cloud: StackRow[];
}

/**
 * Only the choices one phase uses.
 *
 * Done while the page is built, so a phase page carries a few rows rather than the whole file.
 */
export function forPhase(choices: Choices, phase: number): Choices {
  const used = (item: { phases: number[] }): boolean => item.phases.includes(phase);
  return {
    ...choices,
    tools: choices.tools.filter(used),
    languageStack: choices.languageStack.filter(used),
    cloudServices: choices.cloudServices.filter(used),
  };
}

/** The stack for one path: the learner's tools, then what the language and cloud bring. */
export function stackFor(choices: Choices, path: ResolvedPath): Stack {
  // A deploy target that *is* a cloud service would otherwise be listed twice.
  const covered = new Set<string | undefined>();

  const tools = choices.tools.map((category) => {
    const option = pick(category.options, path.tools[category.id]);
    covered.add(option.cloudService);
    return { area: category.name, ...toolLink(choices, option, path) };
  });

  return {
    tools,
    language: choices.languageStack.map((row) => ({ area: row.area, ...row[path.language] })),
    cloud: choices.cloudServices
      .filter((service) => !covered.has(service.id))
      .map((service) => ({ area: service.need, ...service[path.cloud] })),
  };
}

/**
 * The same choices as Markdown tables, for `STACK.md`.
 *
 * People reading the roadmap on GitHub should not need the site to see the alternatives. The
 * tables are generated from the data and a test compares them with the file, so the two can
 * not disagree.
 */
export function stackTables(choices: Choices): string {
  const link = ({ name, url, was }: { name: string; url: string; was?: string }): string =>
    `[${name}](${url})${was ? ` (was ${was})` : ""}`;
  const table = (head: string[], rows: string[][]): string =>
    [head, head.map(() => "----"), ...rows].map((cells) => `| ${cells.join(" | ")} |`).join("\n");

  const languageHead = choices.languages.map((language) =>
    language.recommended ? `${language.name} (recommended)` : language.name,
  );
  const cloudHead = choices.clouds.map((cloud) =>
    cloud.recommended ? `${cloud.name} (recommended)` : cloud.name,
  );
  const optionCell = (option: ToolOption): string => {
    const only = option.languages
      ? ` (${choices.languages.find(({ id }) => id === option.languages![0])!.name} only)`
      : "";
    return option.cloudService ? option.name : `${link(option)}${only}`;
  };

  return [
    "### Tools",
    table(
      ["Pick one", "Recommended", "Alternatives"],
      choices.tools.map((category) => [
        category.name,
        optionCell(pick(category.options)),
        category.options
          .filter((option) => !option.recommended)
          .map(optionCell)
          .join(", "),
      ]),
    ),
    "### Cloud",
    table(
      ["You need", ...cloudHead],
      choices.cloudServices.map((service) => [
        service.need,
        ...choices.clouds.map((cloud) => link(service[cloud.id])),
      ]),
    ),
    "### Language",
    table(
      ["Area", ...languageHead],
      choices.languageStack.map((row) => [
        row.area,
        ...choices.languages.map((language) => link(row[language.id])),
      ]),
    ),
  ].join("\n\n");
}
